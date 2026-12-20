"use client";

import { useMemo, useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Legend,
  Readout,
  Segmented,
  VizButton,
  VizFrame,
  clamp,
  scaleLinear,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C, withAlpha } from "@/lib/palette";
import { DEG, fk2, ik2, pathD, quintic, rnd, unwrapNear, type XY } from "./arm";
import { ArmChain, TargetMark, TopBase } from "./parts";

/**
 * A two-link arm seen from above moves its hand from A to B in 2 seconds. Joint space: every joint
 * turns steadily from its start angle to its end angle, and the hand curves. Cartesian: the hand
 * follows the straight line, with IK at every step; near the middle the joints have to spin fast,
 * and through the hole there's no solution at all.
 */

const W = 560;
const PX = 128; // pixels per metre, same on both axes
const L1 = 1.0;
const L2 = 0.6;
const RMIN = L1 - L2;
const RMAX = L1 + L2;
const OX = 268;
const OY = 236;
const H = 330;
const X = scaleLinear([0, 1], [OX, OX + PX]);
const Y = scaleLinear([0, 1], [OY, OY - PX]);
const DUR = 2; // seconds for the move
const N = 160;
const SPEED_LIMIT = 180; // deg/s, the motors' top speed in this picture

type Mode = "joint" | "cartesian";
type Sample = { t1: number; t2: number; ok: boolean; hand: XY };

function plan(A: XY, B: XY, mode: Mode): Sample[] {
  const qa = ik2(A.x, A.y, L1, L2, -1)!;
  const qb = ik2(B.x, B.y, L1, L2, -1)!;
  const out: Sample[] = [];
  if (mode === "joint") {
    const b1 = unwrapNear(qa.t1, qb.t1);
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const t1 = qa.t1 + s * (b1 - qa.t1);
      const t2 = qa.t2 + s * (qb.t2 - qa.t2);
      out.push({ t1, t2, ok: true, hand: fk2(t1, t2, L1, L2).hand });
    }
    return out;
  }
  let prev = qa.t1;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const p = { x: A.x + s * (B.x - A.x), y: A.y + s * (B.y - A.y) };
    const q = ik2(p.x, p.y, L1, L2, -1);
    if (!q) {
      out.push({ t1: NaN, t2: NaN, ok: false, hand: p });
      continue;
    }
    const t1 = unwrapNear(prev, q.t1);
    prev = t1;
    out.push({ t1, t2: q.t2, ok: true, hand: p });
  }
  return out;
}

/** Joint angles at time t along a plan (quintic timing along the path). */
function at(samples: Sample[], t: number) {
  const s = quintic(t / DUR) * N;
  const i = Math.min(N - 1, Math.floor(s));
  const f = s - i;
  const a = samples[i];
  const b = samples[i + 1];
  if (!a.ok || !b.ok) return null;
  return { t1: a.t1 + f * (b.t1 - a.t1), t2: a.t2 + f * (b.t2 - a.t2) };
}

/** Fastest joint speed (deg/s) along the move, and where the plan first breaks (if it does). */
function analyse(samples: Sample[]) {
  const broken = samples.findIndex((s) => !s.ok);
  let fastest = 0;
  if (broken < 0) {
    const M = 600;
    let last = at(samples, 0)!;
    for (let k = 1; k <= M; k++) {
      const t = (k / M) * DUR;
      const q = at(samples, t)!;
      const dt = DUR / M;
      fastest = Math.max(fastest, Math.abs(q.t1 - last.t1) / dt, Math.abs(q.t2 - last.t2) / dt);
      last = q;
    }
  }
  let length = 0;
  for (let i = 1; i < samples.length; i++)
    length += Math.hypot(samples[i].hand.x - samples[i - 1].hand.x, samples[i].hand.y - samples[i - 1].hand.y);
  return { broken, fastest: fastest / DEG, length };
}

const YMIN = -(H - OY - 16) / PX; // lowest point still on screen

const clampReach = (p: XY): XY => {
  const q = { x: p.x, y: Math.max(YMIN, p.y) };
  const r = Math.hypot(q.x, q.y) || 1e-6;
  const rc = clamp(r, RMIN + 0.03, RMAX - 0.03);
  return { x: (q.x / r) * rc, y: (q.y / r) * rc };
};

export function ArmInterpolation() {
  const [A, setA] = useState<XY>({ x: 1.3, y: -0.3 });
  const [B, setB] = useState<XY>({ x: -0.2, y: 1.4 });
  const [mode, setMode] = useState<Mode>("joint");
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();

  const plans = useMemo(() => ({ joint: plan(A, B, "joint"), cartesian: plan(A, B, "cartesian") }), [A, B]);
  const cur = plans[mode];
  const other = plans[mode === "joint" ? "cartesian" : "joint"];
  const info = useMemo(() => analyse(cur), [cur]);
  const straight = Math.hypot(B.x - A.x, B.y - A.y);

  // time at which the Cartesian plan hits the hole (the arm stops there)
  const tStop = useMemo(() => {
    if (info.broken < 0) return DUR;
    const sStop = (info.broken - 1) / N;
    let lo = 0;
    let hi = DUR;
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      if (quintic(mid / DUR) < sStop) lo = mid;
      else hi = mid;
    }
    return lo;
  }, [info.broken]);

  useAnimationFrame(
    (dt) =>
      setT((v) => {
        const n = v + dt;
        if (n >= tStop) {
          setPlaying(false);
          return tStop;
        }
        return n;
      }),
    playing && inView,
  );

  const reset = () => {
    setT(0);
    setPlaying(false);
  };
  const dragA = useSvgDrag(svg, (p) => {
    setA(clampReach({ x: X.invert(p.x), y: Y.invert(p.y) }));
    reset();
  });
  const dragB = useSvgDrag(svg, (p) => {
    setB(clampReach({ x: X.invert(p.x), y: Y.invert(p.y) }));
    reset();
  });

  const q = at(cur, Math.min(t, tStop)) ?? at(cur, 0)!;
  const arm = fk2(q.t1, q.t2, L1, L2);
  const pts = [
    { x: X(0), y: Y(0) },
    { x: X(arm.elbow.x), y: Y(arm.elbow.y) },
    { x: X(arm.hand.x), y: Y(arm.hand.y) },
  ];
  const ghosts = [0.25, 0.5, 0.75].map((f) => at(cur, f * DUR)).filter((g): g is { t1: number; t2: number } => !!g);

  // the path, split into reachable and unreachable stretches
  const okPts = cur.filter((s) => s.ok).map((s) => s.hand);
  const badRuns: XY[][] = [];
  cur.forEach((s, i) => {
    if (!s.ok) {
      if (i === 0 || cur[i - 1].ok) badRuns.push([]);
      badRuns[badRuns.length - 1].push(s.hand);
    }
  });
  const goodRuns: XY[][] = [];
  cur.forEach((s, i) => {
    if (s.ok) {
      if (i === 0 || !cur[i - 1].ok) goodRuns.push([]);
      goodRuns[goodRuns.length - 1].push(s.hand);
    }
  });

  const fast = info.fastest > SPEED_LIMIT;
  const stopped = info.broken >= 0 && t >= tStop - 1e-6 && t > 0;

  const ring = (r: number) => `M${OX - r * PX} ${OY} a${r * PX} ${r * PX} 0 1 0 ${2 * r * PX} 0 a${r * PX} ${r * PX} 0 1 0 ${-2 * r * PX} 0 Z`;

  return (
    <VizFrame
      title="Moving the hand from A to B"
      hint="Drag A and B · switch modes · play"
      readouts={
        <>
          <Readout label="hand travels" value={`${info.length.toFixed(2)} m`} color={C.signal} />
          <Readout label="straight line" value={`${straight.toFixed(2)} m`} color={C.ink2} />
          <Readout
            label="fastest joint"
            value={info.broken >= 0 ? "no solution" : `${info.fastest.toFixed(0)}°/s`}
            color={info.broken >= 0 || fast ? C.b : C.gradInk}
            big
          />
        </>
      }
      controls={
        <>
          <Segmented
            label="Interpolate in"
            options={[
              { value: "joint", label: "Joint space" },
              { value: "cartesian", label: "Cartesian space" },
            ]}
            value={mode}
            onChange={(m) => {
              setMode(m);
              reset();
            }}
          />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              disabled={playing}
              onClick={() => {
                if (reduced) {
                  setT(tStop);
                  return;
                }
                setT(0);
                setPlaying(true);
              }}
            >
              Play 2 s move
            </VizButton>
            <VizButton onClick={reset}>Back to A</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: mode === "joint" ? "hand path, joint space" : "hand path, Cartesian", shape: "line" },
            { color: C.ink3, label: mode === "joint" ? "the Cartesian path" : "the joint-space path", shape: "line" },
            { color: C.b, label: "out of reach", shape: "line" },
            { color: withAlpha(C.ink, 0.25), label: "what the arm can reach" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-link arm moving its hand between two points, in joint space or in a straight line">
          <HatchDefs id={ids.hatch} />
          {/* reachable ring */}
          <path d={ring(RMAX) + " " + ring(RMIN)} fill={withAlpha(C.ink, 0.05)} fillRule="evenodd" />
          <circle cx={OX} cy={OY} r={RMAX * PX} fill="none" stroke={C.lineStrong} strokeWidth={1.4} strokeDasharray="5 5" />
          <circle cx={OX} cy={OY} r={RMIN * PX} fill="none" stroke={C.lineStrong} strokeWidth={1.4} strokeDasharray="5 5" />
          <Label x={OX} y={OY + RMIN * PX - 8} color={C.ink3} size={11}>
            out of reach
          </Label>

          {/* the other mode's path, for comparison */}
          <path d={pathD(other.filter((s) => s.ok).map((s) => s.hand), X, Y)} fill="none" stroke={C.ink3} strokeWidth={1.8} strokeDasharray="5 5" />

          {/* this mode's path */}
          {goodRuns.map((run, i) => (
            <path key={`g${i}`} d={pathD(run, X, Y)} fill="none" stroke={C.signal} strokeWidth={2.6} />
          ))}
          {badRuns.map((run, i) => (
            <path key={`b${i}`} d={pathD(run, X, Y)} fill="none" stroke={C.b} strokeWidth={3} strokeDasharray="2 4" strokeLinecap="round" />
          ))}

          {/* stroboscope: where the arm is at 0.5 s, 1 s and 1.5 s */}
          {ghosts.map((g, i) => {
            const f = fk2(g.t1, g.t2, L1, L2);
            return (
              <ArmChain
                key={i}
                ghost
                pts={[
                  { x: X(0), y: Y(0) },
                  { x: X(f.elbow.x), y: Y(f.elbow.y) },
                  { x: X(f.hand.x), y: Y(f.hand.y) },
                ]}
              />
            );
          })}

          <TopBase x={OX} y={OY} hatchId={ids.hatch} />
          <ArmChain pts={pts} />
          {okPts.length > 0 && stopped && (
            <Label x={pts[2].x} y={pts[2].y - 16} color={C.b} weight={600} size={12}>
              no IK solution ahead
            </Label>
          )}

          {/* A and B */}
          <g {...dragA.handlers}>
            <circle cx={rnd(X(A.x))} cy={rnd(Y(A.y))} r={26} fill="transparent" />
            <TargetMark x={X(A.x)} y={Y(A.y)} />
          </g>
          <Label x={X(A.x) + 18} y={Y(A.y) + 22} anchor="start" color={C.a} weight={700} size={13}>
            A
          </Label>
          <g {...dragB.handlers}>
            <circle cx={rnd(X(B.x))} cy={rnd(Y(B.y))} r={26} fill="transparent" />
            <TargetMark x={X(B.x)} y={Y(B.y)} />
          </g>
          <Label x={X(B.x) + 18} y={Y(B.y) - 12} anchor="start" color={C.a} weight={700} size={13}>
            B
          </Label>
          {fast && info.broken < 0 && (
            <Label x={W - 12} y={H - 12} anchor="end" color={C.b} weight={600} size={12}>
              {`faster than the motors' ${SPEED_LIMIT}°/s`}
            </Label>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
