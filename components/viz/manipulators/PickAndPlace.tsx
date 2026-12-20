"use client";

import { useMemo, useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Readout,
  Segmented,
  VizButton,
  VizFrame,
  clamp,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix, withAlpha } from "@/lib/palette";
import { ik2, quintic, rnd, type XY } from "./arm";
import { ArmChain, Pedestal } from "./parts";

/**
 * A whole pick-and-place, seen from the side, one phase at a time. A three-joint arm (shoulder,
 * elbow, wrist) keeps its gripper pointing down. Joint-space moves get it near; straight
 * Cartesian moves do the last few centimetres. Add a 2 cm perception error: the pre-grasp pose and
 * the straight descent with wide-open fingers absorb it, and closing the jaws centres the block.
 * Skip the pre-grasp and the fingers sweep in sideways and clip the block.
 */

const W = 560;
const H = 392;
const S = 600; // px per metre
const X = (x: number) => 280 + (x - 0.3) * S;
const Y = (y: number) => H - 30 - y * S;

const SH = { x: 0, y: 0.32 }; // shoulder
const L1 = 0.32;
const L2 = 0.3;
const L3 = 0.1; // wrist to tool point
const BLOCK = { x: 0.3, w: 0.04, h: 0.06 };
const SHELF = { x0: 0.47, x1: 0.67, h: 0.08 };
const PLACE_X = 0.56;
const HOME = { x: 0.45, y: 0.3 };
const OPEN = 0.1; // gap between the fingers when open
const TH = 0.005; // half a finger's thickness
const TIP = 0.025; // fingertips sit this far below the tool point
const FINGER = 0.06;
const ABOVE = 0.12; // pre-grasp height above the grasp
const CAM = { x: 0.64, y: 0.56 };

type Q = [number, number, number];
type Kind = "look" | "joint" | "line" | "close" | "open";
type Phase = { name: string; info: string; dur: number; kind: Kind; a: XY; b: XY };

function ik3(tool: XY): Q {
  const w = { x: tool.x - SH.x, y: tool.y + L3 - SH.y };
  const a = ik2(w.x, w.y, L1, L2, -1);
  const b = ik2(w.x, w.y, L1, L2, 1);
  const s = !b || (a && Math.sin(a.t1) >= Math.sin(b.t1)) ? a! : b;
  return [s.t1, s.t2, -Math.PI / 2 - s.t1 - s.t2];
}

function fk3(q: Q) {
  const e = { x: SH.x + L1 * Math.cos(q[0]), y: SH.y + L1 * Math.sin(q[0]) };
  const w = { x: e.x + L2 * Math.cos(q[0] + q[1]), y: e.y + L2 * Math.sin(q[0] + q[1]) };
  const t = { x: w.x + L3 * Math.cos(q[0] + q[1] + q[2]), y: w.y + L3 * Math.sin(q[0] + q[1] + q[2]) };
  return { e, w, t };
}

function phasesFor(est: number, skip: boolean): Phase[] {
  const grasp = { x: est, y: BLOCK.h / 2 };
  const pre = { x: est, y: BLOCK.h / 2 + ABOVE };
  const place = { x: PLACE_X, y: SHELF.h + BLOCK.h / 2 };
  const prePlace = { x: PLACE_X, y: SHELF.h + BLOCK.h / 2 + ABOVE };
  return [
    { name: "Look", info: "The camera spots the block. Detection plus depth gives a 3D point, and the camera-to-base transform puts it in the robot's frame.", dur: 1.1, kind: "look", a: HOME, b: HOME },
    skip
      ? { name: "Approach", info: "One joint-space move straight to the grasp pose. Quick, but nothing controls the direction the fingers arrive from.", dur: 1.8, kind: "joint", a: HOME, b: grasp }
      : { name: "Approach", info: "A joint-space move to the pre-grasp pose, 12 cm above where the robot thinks the block is. Fast, and well clear of everything.", dur: 1.6, kind: "joint", a: HOME, b: pre },
    { name: "Descend", info: skip ? "Skipped: there's no pre-grasp pose to descend from." : "Straight down in Cartesian space, slowly, with the fingers wide open.", dur: skip ? 0 : 1.1, kind: "line", a: pre, b: grasp },
    { name: "Close", info: "The fingers close until they stop. Parallel jaws push the block into the middle. Check: they stopped 4 cm apart, the block's width, so it's in the hand.", dur: 0.9, kind: "close", a: grasp, b: grasp },
    { name: "Lift", info: "Straight up, so the block doesn't drag along the table or knock its neighbours.", dur: 0.9, kind: "line", a: grasp, b: pre },
    { name: "Move", info: "A joint-space move to the pre-place pose above the shelf.", dur: 1.5, kind: "joint", a: pre, b: prePlace },
    { name: "Lower", info: "Straight down until the block sits on the shelf.", dur: 0.9, kind: "line", a: prePlace, b: place },
    { name: "Open", info: "Release, then check: the block should stay put when the fingers open.", dur: 0.6, kind: "open", a: place, b: place },
    { name: "Retreat", info: "Straight up and back to the ready pose, out of the camera's way, for the next pick.", dur: 1.4, kind: "joint", a: place, b: HOME },
  ];
}

type Frame = { q: Q; open: number; block: { x: number; y: number; held: boolean }; phase: number; u: number };

function frameAt(phases: Phase[], starts: number[], t: number): Frame {
  let i = phases.length - 1;
  for (let k = 0; k < phases.length; k++) if (t <= starts[k] + phases[k].dur) { i = k; break; }
  const ph = phases[i];
  const u = ph.dur > 0 ? clamp((t - starts[i]) / ph.dur, 0, 1) : 1;
  const s = quintic(u);
  let q: Q;
  if (ph.kind === "joint") {
    const qa = ik3(ph.a);
    const qb = ik3(ph.b);
    q = [qa[0] + s * (qb[0] - qa[0]), qa[1] + s * (qb[1] - qa[1]), qa[2] + s * (qb[2] - qa[2])];
  } else if (ph.kind === "line") {
    q = ik3({ x: ph.a.x + s * (ph.b.x - ph.a.x), y: ph.a.y + s * (ph.b.y - ph.a.y) });
  } else q = ik3(ph.a);

  const closeIdx = 3;
  const openIdx = 7;
  let open = OPEN;
  if (i === closeIdx) open = OPEN + s * (BLOCK.w - OPEN);
  else if (i > closeIdx && i < openIdx) open = BLOCK.w;
  else if (i === openIdx) open = BLOCK.w + s * (OPEN - BLOCK.w);

  const tool = fk3(q).t;
  let block = { x: BLOCK.x, y: 0, held: false };
  if (i === closeIdx) {
    // the fingers push the block towards the middle as they close
    const lo = tool.x - open / 2 + BLOCK.w / 2;
    const hi = tool.x + open / 2 - BLOCK.w / 2;
    block = { x: clamp(BLOCK.x, Math.min(lo, hi), Math.max(lo, hi)), y: 0, held: false };
  } else if (i > closeIdx && i < openIdx) block = { x: tool.x, y: tool.y - BLOCK.h / 2, held: true };
  else if (i >= openIdx) block = { x: PLACE_X, y: SHELF.h, held: false };
  return { q, open, block, phase: i, u };
}

/** Do the fingers overlap the block (still on the table) at this pose? */
function clips(q: Q, open: number) {
  const tool = fk3(q).t;
  const y0 = tool.y - TIP;
  const y1 = tool.y - TIP + FINGER;
  for (const side of [-1, 1]) {
    const cx = tool.x + side * (open / 2 + TH);
    if (cx + TH > BLOCK.x - BLOCK.w / 2 && cx - TH < BLOCK.x + BLOCK.w / 2 && y0 < BLOCK.h && y1 > 0) return true;
  }
  return false;
}

export function PickAndPlace() {
  const [error, setError] = useState<"none" | "2cm">("none");
  const [skip, setSkip] = useState<"use" | "skip">("use");
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [stopAt, setStopAt] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();

  const est = BLOCK.x - (error === "2cm" ? 0.02 : 0);
  const plan = useMemo(() => {
    const phases = phasesFor(est, skip === "skip");
    const starts: number[] = [];
    let acc = 0;
    for (const p of phases) {
      starts.push(acc);
      acc += p.dur;
    }
    // first moment the fingers clip the block before the grasp
    let hit: number | null = null;
    const endApproach = starts[3];
    for (let k = 0; k <= 600; k++) {
      const tt = (k / 600) * endApproach;
      const f = frameAt(phases, starts, tt);
      if (clips(f.q, OPEN)) {
        hit = tt;
        break;
      }
    }
    return { phases, starts, total: acc, hit };
  }, [est, skip]);

  const TIP_OVER = 0.7;
  const end = plan.hit !== null ? plan.hit + TIP_OVER : plan.total;

  useAnimationFrame(
    (dt) => {
      const limit = stopAt ?? end;
      const n = t + dt;
      if (n >= limit) {
        setT(limit);
        setPlaying(false);
        setStopAt(null);
        return;
      }
      setT(n);
    },
    playing && inView,
  );

  const restart = () => {
    setT(0);
    setPlaying(false);
    setStopAt(null);
  };
  const tArm = plan.hit !== null ? Math.min(t, plan.hit) : t;
  const f = frameAt(plan.phases, plan.starts, Math.min(tArm, plan.total - 1e-6));
  const crashed = plan.hit !== null && t >= plan.hit;
  const tip = crashed ? clamp((t - plan.hit!) / TIP_OVER, 0, 1) : 0;
  const { e, w, t: tool } = fk3(f.q);
  const phase = crashed ? plan.phases.findIndex((_, k) => plan.starts[k] + plan.phases[k].dur > plan.hit!) : f.phase;
  const finished = !crashed && t >= plan.total - 1e-6;

  const next = () => {
    const k = plan.starts.findIndex((s0, k2) => s0 + plan.phases[k2].dur > t + 1e-6);
    const stop = k < 0 ? end : Math.min(end, plan.starts[k] + plan.phases[k].dur);
    if (reduced) {
      setT(stop);
      return;
    }
    setStopAt(stop);
    setPlaying(true);
  };

  // drawing helpers
  const fingerRects = (() => {
    const out: { x: number; y: number; w: number; h: number }[] = [];
    for (const side of [-1, 1]) {
      const cx = tool.x + side * (f.open / 2 + TH);
      out.push({ x: X(cx - TH), y: Y(tool.y - TIP + FINGER), w: 2 * TH * S, h: FINGER * S });
    }
    return out;
  })();
  const palmY = Y(tool.y - TIP + FINGER);
  const blockDraw = (() => {
    if (!crashed) return { x: f.block.x, y: f.block.y, rot: 0 };
    return { x: BLOCK.x, y: 0, rot: -90 * Math.sin((tip * Math.PI) / 2) };
  })();
  const bx = X(blockDraw.x - BLOCK.w / 2);
  const by = Y(blockDraw.y + BLOCK.h);
  const pivot = { x: X(BLOCK.x - BLOCK.w / 2), y: Y(0) };
  const showEstimate = t >= plan.phases[0].dur * 0.7 && f.phase < 3 && !crashed;
  const looking = f.phase === 0 && t > 0.1;

  const phaseInfo = crashed
    ? "Without a pre-grasp, the fingers arrive from the side and sweep through where the block is. The block gets knocked over."
    : t === 0
      ? "Press Play to run the whole job, or Next phase to go one step at a time."
      : plan.phases[phase].info;

  return (
    <VizFrame
      title="Pick and place, phase by phase"
      hint="Play or step · add an error · skip the pre-grasp"
      readouts={
        <>
          <Readout label="phase" value={t === 0 ? "ready" : `${phase + 1} of 9 · ${plan.phases[phase].name}`} color={C.signal} big />
          <Readout label="time" value={`${t.toFixed(1)} s`} />
          {crashed && tip > 0.2 && <Readout label="✗" value="knocked the block over" color={C.bad} />}
          {finished && <Readout label="✓" value="block on the shelf" color={C.good} />}
        </>
      }
      controls={
        <>
          <Segmented
            label="Perception error"
            options={[
              { value: "none", label: "None" },
              { value: "2cm", label: "2 cm off" },
            ]}
            value={error}
            onChange={(v) => {
              setError(v);
              restart();
            }}
          />
          <Segmented
            label="Pre-grasp pose"
            options={[
              { value: "use", label: "Use it" },
              { value: "skip", label: "Skip it" },
            ]}
            value={skip}
            onChange={(v) => {
              setSkip(v);
              restart();
            }}
          />
          <div className="flex flex-wrap items-end gap-2">
            <VizButton
              variant="primary"
              onClick={() => {
                if (reduced) {
                  setT(end);
                  return;
                }
                if (t >= end - 1e-6) setT(0);
                setStopAt(null);
                setPlaying((p) => !p);
              }}
            >
              {playing && stopAt === null ? "Pause" : "Play"}
            </VizButton>
            <VizButton onClick={next} disabled={t >= end - 1e-6 || playing}>
              Next phase
            </VizButton>
            <VizButton onClick={restart}>Restart</VizButton>
          </div>
        </>
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot arm picking a block from a table and placing it on a shelf">
          <HatchDefs id={ids.hatch} />
          {/* table and shelf */}
          <rect x={14} y={Y(0)} width={W - 28} height={14} fill={`url(#${ids.hatch})`} />
          <line x1={14} x2={W - 14} y1={Y(0)} y2={Y(0)} stroke={C.ink2} strokeWidth={1.5} />
          <rect x={X(SHELF.x0)} y={Y(SHELF.h)} width={(SHELF.x1 - SHELF.x0) * S} height={SHELF.h * S} fill={C.surface2} stroke={C.ink2} strokeWidth={1.5} />
          <rect x={X(SHELF.x0)} y={Y(SHELF.h)} width={(SHELF.x1 - SHELF.x0) * S} height={SHELF.h * S} fill={`url(#${ids.hatch})`} />
          <Label x={X((SHELF.x0 + SHELF.x1) / 2)} y={Y(SHELF.h / 2) + 4} color={C.ink3} size={12}>
            shelf
          </Label>
          {/* place target */}
          <rect
            x={X(PLACE_X - BLOCK.w / 2)}
            y={Y(SHELF.h + BLOCK.h)}
            width={BLOCK.w * S}
            height={BLOCK.h * S}
            fill="none"
            stroke={C.a}
            strokeWidth={1.8}
            strokeDasharray="4 3"
          />
          <Label x={X(PLACE_X)} y={Y(SHELF.h + BLOCK.h) - 8} color={C.a} size={12} weight={600}>
            place here
          </Label>

          {/* camera */}
          <line x1={X(CAM.x)} x2={X(CAM.x)} y1={0} y2={Y(CAM.y) - 8} stroke={C.ink2} strokeWidth={2} />
          <rect x={X(CAM.x) - 13} y={Y(CAM.y) - 9} width={26} height={16} rx={3} fill={C.surface} stroke={C.ink} strokeWidth={2} />
          <circle cx={X(CAM.x) - 5} cy={Y(CAM.y) + 9} r={4} fill={C.surface} stroke={C.ink} strokeWidth={1.6} />
          <Label x={X(CAM.x) - 20} y={Y(CAM.y) + 4} anchor="end" color={C.ink3} size={12}>
            camera
          </Label>
          {looking && (
            <g>
              <line x1={X(CAM.x) - 5} y1={Y(CAM.y) + 12} x2={X(BLOCK.x - BLOCK.w / 2)} y2={Y(BLOCK.h)} stroke={C.a} strokeWidth={1.4} strokeDasharray="4 4" />
              <line x1={X(CAM.x) - 5} y1={Y(CAM.y) + 12} x2={X(BLOCK.x + BLOCK.w / 2)} y2={Y(BLOCK.h)} stroke={C.a} strokeWidth={1.4} strokeDasharray="4 4" />
            </g>
          )}

          {/* where the block started, once the fingers have pushed it */}
          {!crashed && (f.phase === 3 || f.phase === 4) && Math.abs(f.block.x - BLOCK.x) > 0.002 && (
            <g>
              <rect
                x={rnd(X(BLOCK.x - BLOCK.w / 2))}
                y={rnd(Y(BLOCK.h))}
                width={BLOCK.w * S}
                height={BLOCK.h * S}
                rx={2}
                fill="none"
                stroke={C.ink3}
                strokeWidth={1.4}
                strokeDasharray="3 3"
              />
              {f.phase === 4 && (
                <Label x={X(BLOCK.x + BLOCK.w / 2) + 6} y={Y(BLOCK.h / 2) + 4} anchor="start" color={C.ink3} size={12}>
                  it was here
                </Label>
              )}
            </g>
          )}
          {/* the real block */}
          <g transform={blockDraw.rot ? `rotate(${blockDraw.rot.toFixed(1)} ${rnd(pivot.x)} ${rnd(pivot.y)})` : undefined}>
            <rect x={rnd(bx)} y={rnd(by)} width={BLOCK.w * S} height={BLOCK.h * S} rx={2} fill={mix(C.ink, 0.12)} stroke={C.ink} strokeWidth={2} />
          </g>
          {/* where the robot thinks it is */}
          {showEstimate && (
            <g>
              <rect
                x={rnd(X(est - BLOCK.w / 2) - 3)}
                y={rnd(Y(BLOCK.h) - 3)}
                width={BLOCK.w * S + 6}
                height={BLOCK.h * S + 6}
                rx={3}
                fill="none"
                stroke={C.signal}
                strokeWidth={2}
                strokeDasharray="5 3"
              />
              {error === "2cm" && (
                <Label x={X(est) - 8} y={Y(BLOCK.h) - 12} anchor="end" color={C.signal} size={12} weight={600}>
                  robot thinks it's here
                </Label>
              )}
            </g>
          )}

          {/* the arm */}
          <Pedestal x={X(0)} y={Y(SH.y) + 9} floorY={Y(0)} hatchId={ids.hatch} />
          <ArmChain pts={[{ x: X(SH.x), y: Y(SH.y) }, { x: X(e.x), y: Y(e.y) }, { x: X(w.x), y: Y(w.y) }]} hand={false} />
          <line x1={rnd(X(w.x))} y1={rnd(Y(w.y))} x2={rnd(X(tool.x))} y2={rnd(palmY)} stroke={C.ink} strokeWidth={5} strokeLinecap="round" />
          <circle cx={rnd(X(w.x))} cy={rnd(Y(w.y))} r={5.5} fill={C.surface} stroke={C.ink} strokeWidth={2.2} />
          <line
            x1={rnd(X(tool.x - f.open / 2 - 2 * TH))}
            x2={rnd(X(tool.x + f.open / 2 + 2 * TH))}
            y1={rnd(palmY)}
            y2={rnd(palmY)}
            stroke={C.ink}
            strokeWidth={4}
            strokeLinecap="round"
          />
          {fingerRects.map((r, k) => (
            <rect key={k} x={rnd(r.x)} y={rnd(r.y)} width={rnd(r.w)} height={rnd(r.h)} rx={1.5} fill={crashed ? C.b : C.ink} />
          ))}
          <circle cx={rnd(X(tool.x))} cy={rnd(Y(tool.y))} r={3.5} fill={C.signal} stroke={C.surface} strokeWidth={1.2} />
          {crashed && (
            <Label x={X(BLOCK.x)} y={Y(BLOCK.h) - 46} color={C.b} weight={600} size={12}>
              clipped the block
            </Label>
          )}
        </svg>

        {/* timeline */}
        <div className="px-5 pb-1">
          <div className="flex h-7 w-full gap-[3px]" aria-hidden>
            {plan.phases.map((p, k) => {
              if (p.dur === 0)
                return (
                  <div key={k} className="grid w-4 shrink-0 place-items-center rounded border border-dashed border-line-strong font-mono text-[10px] text-ink-3">
                    {k + 1}
                  </div>
                );
              const s0 = plan.starts[k];
              const cut = plan.hit !== null && s0 >= plan.hit;
              const fill = clamp((Math.min(t, plan.hit ?? Infinity) - s0) / p.dur, 0, 1);
              const current = k === phase && t > 0;
              return (
                <div
                  key={k}
                  className="relative grid place-items-center overflow-hidden rounded font-mono text-[11px]"
                  style={{
                    flexGrow: p.dur,
                    flexBasis: 0,
                    background: cut ? withAlpha(C.b, 0.08) : C.surface2,
                    border: `1px solid ${current ? C.signal : C.line}`,
                    color: current ? C.signal : C.ink3,
                  }}
                >
                  <div className="absolute inset-y-0 left-0" style={{ width: `${fill * 100}%`, background: withAlpha(C.signal, 0.18) }} />
                  <span className="relative font-semibold">{k + 1}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-2 min-h-[3.5rem] text-sm leading-snug text-ink-2">
            {t > 0 && !crashed && <span className="font-semibold text-ink">{plan.phases[phase].name}. </span>}
            {phaseInfo}
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
