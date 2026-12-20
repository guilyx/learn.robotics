"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  Arrow,
  Label,
  Legend,
  Segmented,
  VizButton,
  VizFrame,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { contactVelocity, rad } from "./rolling";
import { Castor, Wheel, type WheelKind } from "./parts";

/**
 * Push a robot base in a direction and see whether its wheels allow it. Fixed wheels can only
 * roll along their length; asking them to slide sideways means skidding (or not moving at all).
 */

const W = 560;
const H = 372;
const CX = W / 2;
const CY = 190;
const PX = 230; // pixels per metre for the robot drawing
const SPEED = 0.3; // m/s for the pushes
const SPIN = 1; // rad/s for the spins
const VPX = 120; // pixels per m/s for the wheel arrows

type WheelDef = { x: number; y: number; kind: WheelKind | "steer"; dir?: number; s?: number; len?: number };
type Base = {
  key: string;
  label: string;
  body: "disc" | "box" | "car" | "tri";
  wheels: WheelDef[];
  skidTurn?: boolean;
  note: string;
};

const TRACK_PTS = [-0.24, -0.12, 0, 0.12, 0.24];

const BASES: Base[] = [
  {
    key: "diff",
    label: "Diff drive",
    body: "disc",
    wheels: [
      { x: 0, y: 0.25, kind: "fixed" },
      { x: 0, y: -0.25, kind: "fixed" },
      { x: -0.14, y: 0, kind: "castor" },
    ],
    note: "Two fixed wheels on one axle, and a castor to stop it tipping.",
  },
  {
    key: "car",
    label: "Car",
    body: "car",
    wheels: [
      { x: -0.18, y: 0.19, kind: "fixed" },
      { x: -0.18, y: -0.19, kind: "fixed" },
      { x: 0.18, y: 0.19, kind: "steer" },
      { x: 0.18, y: -0.19, kind: "steer" },
    ],
    note: "Fixed rear wheels, front wheels that steer (up to 35°).",
  },
  {
    key: "skid",
    label: "Skid steer",
    body: "box",
    wheels: [
      { x: 0.16, y: 0.22, kind: "fixed" },
      { x: 0.16, y: -0.22, kind: "fixed" },
      { x: -0.16, y: 0.22, kind: "fixed" },
      { x: -0.16, y: -0.22, kind: "fixed" },
    ],
    skidTurn: true,
    note: "Four fixed wheels, no steering. Each side is driven like a diff drive.",
  },
  {
    key: "tracks",
    label: "Tracks",
    body: "box",
    wheels: TRACK_PTS.flatMap((x) => [
      { x, y: 0.22, kind: "fixed" as const, len: 0 },
      { x, y: -0.22, kind: "fixed" as const, len: 0 },
    ]),
    skidTurn: true,
    note: "Two tracks: a skid steer with its wheels joined into belts.",
  },
  {
    key: "omni",
    label: "Omni",
    body: "tri",
    wheels: [90, 210, 330].map((a) => ({ x: 0.22 * Math.cos(rad(a)), y: 0.22 * Math.sin(rad(a)), kind: "omni" as const, dir: rad(a + 90) })),
    note: "Three omni wheels at 120°. Rollers let each wheel slide sideways.",
  },
  {
    key: "mecanum",
    label: "Mecanum",
    body: "box",
    wheels: [
      { x: 0.16, y: 0.22, kind: "mecanum", s: -1 },
      { x: 0.16, y: -0.22, kind: "mecanum", s: 1 },
      { x: -0.16, y: 0.22, kind: "mecanum", s: 1 },
      { x: -0.16, y: -0.22, kind: "mecanum", s: -1 },
    ],
    note: "Four mecanum wheels with rollers at 45°.",
  },
];

type Motion = { key: string; label: string; vx: number; vy: number; omega: number };
const D = Math.SQRT1_2;
const MOTIONS: Motion[] = [
  { key: "f", label: "forward", vx: 1, vy: 0, omega: 0 },
  { key: "fl", label: "forward-left", vx: D, vy: D, omega: 0 },
  { key: "l", label: "left", vx: 0, vy: 1, omega: 0 },
  { key: "bl", label: "back-left", vx: -D, vy: D, omega: 0 },
  { key: "b", label: "back", vx: -1, vy: 0, omega: 0 },
  { key: "br", label: "back-right", vx: -D, vy: -D, omega: 0 },
  { key: "r", label: "right", vx: 0, vy: -1, omega: 0 },
  { key: "fr", label: "forward-right", vx: D, vy: -D, omega: 0 },
  { key: "ccw", label: "spin left", vx: 0, vy: 0, omega: 1 },
  { key: "cw", label: "spin right", vx: 0, vy: 0, omega: -1 },
];

type Verdict = "yes" | "skid" | "no";

/** Per-wheel analysis of one motion: what each wheel's contact point would have to do. */
function analyse(base: Base, m: Motion) {
  const vx = m.vx * SPEED;
  const vy = m.vy * SPEED;
  const om = m.omega * SPIN;
  let sliding = false;
  let steerLimit = false;
  const wheels = base.wheels.map((w) => {
    const vc = contactVelocity(vx, vy, om, w.x, w.y);
    const dir = w.dir ?? 0;
    const roll = vc.x * Math.cos(dir) + vc.y * Math.sin(dir);
    const side = -vc.x * Math.sin(dir) + vc.y * Math.cos(dir);
    let angle = dir;
    let slip = 0;
    if (w.kind === "fixed") {
      if (Math.abs(side) > 1e-6) {
        sliding = true;
        slip = side;
      }
    } else if (w.kind === "steer") {
      const a = Math.atan2(vc.y, vc.x);
      // a wheel can point either way along its line; steering covers ±35° around straight ahead
      const ahead = Math.abs(a) <= Math.PI / 2 ? a : a - Math.sign(a) * Math.PI;
      if (Math.abs(ahead) > rad(35) + 1e-6) {
        steerLimit = true;
        angle = Math.sign(ahead) * rad(35);
        slip = -vc.x * Math.sin(angle) + vc.y * Math.cos(angle);
      } else angle = ahead;
    } else if (w.kind === "castor") {
      angle = Math.hypot(vc.x, vc.y) > 1e-6 ? Math.atan2(vc.y, vc.x) : 0;
    }
    return { w, vc, roll, side, slip, angle };
  });
  const pureSpin = m.vx === 0 && m.vy === 0;
  const verdict: Verdict = !sliding && !steerLimit ? "yes" : base.skidTurn && pureSpin ? "skid" : "no";
  return { wheels, verdict, steerLimit };
}

function explain(base: Base, m: Motion, verdict: Verdict, steerLimit: boolean) {
  if (verdict === "yes") {
    if (base.key === "omni" || base.key === "mecanum") return `${m.label[0].toUpperCase()}${m.label.slice(1)}: yes. The rollers take up any sideways motion at the wheels.`;
    return `${m.label[0].toUpperCase()}${m.label.slice(1)}: yes. Every wheel can roll that way without sliding.`;
  }
  if (verdict === "skid") return `${m.label[0].toUpperCase()}${m.label.slice(1)}: yes, but the wheels scrape sideways (crimson) while it turns.`;
  if (steerLimit && base.key === "car") return `${m.label[0].toUpperCase()}${m.label.slice(1)}: no. The rear wheels would have to slide, and the front ones can't steer that far.`;
  return `${m.label[0].toUpperCase()}${m.label.slice(1)}: no. The fixed wheels would have to slide sideways (crimson).`;
}

function ease(t: number) {
  return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
}

export function BasePusher({ initial = "diff" }: { initial?: string }) {
  const [baseKey, setBaseKey] = useState(String(initial));
  const [seen, setSeen] = useState<Record<string, string[]>>({});
  const [last, setLast] = useState<string | null>(null);
  const [t, setT] = useState(99);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();

  const base = BASES.find((b) => b.key === baseKey) ?? BASES[0];
  const seenHere = seen[base.key] ?? [];
  const lastMotion = MOTIONS.find((m) => m.key === last) ?? null;
  const lastResult = lastMotion ? analyse(base, lastMotion) : null;

  useAnimationFrame((dt) => setT((v) => Math.min(99, v + dt)), inView && t < 2 && !reduced);

  const push = (m: Motion) => {
    setLast(m.key);
    setSeen((s) => ({ ...s, [base.key]: Array.from(new Set([...(s[base.key] ?? []), m.key])) }));
    setT(0);
  };

  // where the robot is drawn: slides out and back for allowed moves, shakes for blocked ones
  let ox = 0, oy = 0, rot = 0;
  if (lastMotion && lastResult && !reduced && t < 2) {
    if (lastResult.verdict === "no") {
      const shake = t < 0.5 ? Math.sin(t * 50) * 4 * (1 - t / 0.5) : 0;
      ox = -lastMotion.vy * shake;
      oy = -lastMotion.vx * shake;
    } else {
      const f = t < 0.8 ? ease(t / 0.8) : t < 1.3 ? 1 : 1 - ease((t - 1.3) / 0.6);
      ox = -lastMotion.vy * 46 * f;
      oy = -lastMotion.vx * 46 * f;
      rot = lastMotion.omega * 50 * f; // degrees, counter-clockwise
    }
  }

  const rMin = 104;
  const rMax = 152;
  const colourOf = (v: Verdict | null) => (v === null ? C.ink3 : v === "no" ? C.bad : C.good);

  return (
    <VizFrame
      title="Which ways can it go?"
      hint="Tap an arrow to push the robot"
      controls={
        <>
          <div className="sm:col-span-2">
            <Segmented
              label="Base"
              options={BASES.map((b) => ({ value: b.key, label: b.label }))}
              value={base.key}
              onChange={(k) => {
                setBaseKey(k);
                setLast(null);
                setT(99);
              }}
            />
          </div>
          <div className="flex items-end gap-2">
            <VizButton onClick={() => setSeen((s) => ({ ...s, [base.key]: MOTIONS.map((m) => m.key) }))}>Show all</VizButton>
            <VizButton
              onClick={() => {
                setSeen((s) => ({ ...s, [base.key]: [] }));
                setLast(null);
              }}
            >
              Clear
            </VizButton>
          </div>
        </>
      }
      caption={
        <div className="space-y-2">
          <p>
            <span className="text-ink">{base.label}.</span> {base.note}{" "}
            {lastMotion && lastResult ? <span className="text-ink">{explain(base, lastMotion, lastResult.verdict, lastResult.steerLimit)}</span> : null}
          </p>
          <Legend
            items={[
              { color: C.good, label: "✓ it can move this way directly" },
              { color: C.bad, label: "✗ it can't" },
              { color: C.grad, label: "how each wheel rolls", shape: "line" },
              { color: C.b, label: "sideways sliding", shape: "line" },
            ]}
          />
        </div>
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label={`A ${base.label} robot base with arrows for each direction it could be pushed`}>
          {/* direction arrows */}
          {MOTIONS.filter((m) => m.omega === 0).map((m) => {
            const ux = -m.vy;
            const uy = -m.vx;
            const v = seenHere.includes(m.key) ? analyse(base, m).verdict : null;
            const col = colourOf(v);
            const tip = { x: CX + ux * rMax, y: CY + uy * rMax };
            const badge = { x: CX + ux * (rMax + 20), y: CY + uy * (rMax + 20) };
            const isLast = last === m.key;
            return (
              <g key={m.key} onClick={() => push(m)} style={{ cursor: "pointer" }} role="button" aria-label={`push ${m.label}`}>
                <line x1={CX + ux * rMin} y1={CY + uy * rMin} x2={tip.x} y2={tip.y} stroke="transparent" strokeWidth={34} />
                <Arrow
                  from={{ x: CX + ux * rMin, y: CY + uy * rMin }}
                  to={tip}
                  color={col}
                  width={isLast ? 4 : v === null ? 2.2 : 3}
                  head={isLast ? 13 : 11}
                  dashed={v === "no"}
                />
                {v !== null && (
                  <Label x={badge.x} y={badge.y + 5} color={col} weight={700} size={15}>
                    {v === "no" ? "✗" : "✓"}
                  </Label>
                )}
              </g>
            );
          })}

          {/* spin buttons */}
          {MOTIONS.filter((m) => m.omega !== 0).map((m) => {
            const left = m.omega > 0;
            const cx = left ? 70 : W - 70;
            const cy = 58;
            const v = seenHere.includes(m.key) ? analyse(base, m).verdict : null;
            const col = colourOf(v);
            const r = 22;
            const a0 = left ? rad(-40) : rad(220);
            const a1 = left ? rad(200) : rad(-20);
            const p0 = { x: cx + r * Math.cos(a0), y: cy - r * Math.sin(a0) };
            const p1 = { x: cx + r * Math.cos(a1), y: cy - r * Math.sin(a1) };
            const tang = left ? a1 + Math.PI / 2 : a1 - Math.PI / 2;
            const head = { x: p1.x + Math.cos(tang) * 9, y: p1.y - Math.sin(tang) * 9 };
            return (
              <g key={m.key} onClick={() => push(m)} style={{ cursor: "pointer" }} role="button" aria-label={m.label}>
                <circle cx={cx} cy={cy} r={34} fill="transparent" />
                <path
                  d={`M${p0.x} ${p0.y} A${r} ${r} 0 1 ${left ? 0 : 1} ${p1.x} ${p1.y}`}
                  fill="none"
                  stroke={col}
                  strokeWidth={last === m.key ? 4 : 2.6}
                  strokeDasharray={v === "no" ? "5 4" : undefined}
                />
                <Arrow from={p1} to={head} color={col} width={2.6} head={10} />
                <Label x={cx} y={cy + 44} color={col === C.ink3 ? C.ink2 : col} weight={600} size={13}>
                  {v === null ? m.label : `${m.label} ${v === "no" ? "✗" : "✓"}`}
                </Label>
                {v === "skid" && (
                  <Label x={cx} y={cy + 60} color={C.b} size={12}>
                    by skidding
                  </Label>
                )}
              </g>
            );
          })}

          {/* the robot, body frame: x forward (up on screen), y left */}
          <g transform={`translate(${CX + ox} ${CY + oy}) rotate(${-90 - rot})`}>
            <BaseBody base={base} />
            {base.wheels.map((w, i) => {
              const a = lastResult?.wheels[i];
              const cx = w.x * PX;
              const cy = -w.y * PX;
              if (w.kind === "castor") return <Castor key={i} cx={cx} cy={cy} angle={a?.angle ?? 0} size={30} />;
              if (base.key === "tracks") return null;
              const angle = w.kind === "steer" ? (a?.angle ?? 0) : (w.dir ?? 0);
              return (
                <Wheel
                  key={i}
                  cx={cx}
                  cy={cy}
                  len={0.15 * PX}
                  wid={0.055 * PX}
                  angle={angle}
                  kind={w.kind === "steer" ? "fixed" : w.kind}
                  s={w.s ?? 1}
                />
              );
            })}
            {base.key === "tracks" &&
              [0.22, -0.22].map((y) => <Wheel key={y} cx={0} cy={-y * PX} len={0.62 * PX} wid={0.08 * PX} kind="track" />)}

            {/* what each wheel's contact point would have to do */}
            {lastResult &&
              lastResult.wheels.map((a, i) => {
                const p = { x: a.w.x * PX, y: -a.w.y * PX };
                if (a.w.kind === "castor") return null;
                const out: ReactNode[] = [];
                const dir = a.w.kind === "steer" ? a.angle : (a.w.dir ?? 0);
                const free = a.w.kind === "omni" || a.w.kind === "mecanum";
                if (free) {
                  out.push(<Arrow key="v" from={p} to={{ x: p.x + a.vc.x * VPX, y: p.y - a.vc.y * VPX }} color={C.grad} width={2.6} head={8} />);
                } else {
                  const roll = a.vc.x * Math.cos(dir) + a.vc.y * Math.sin(dir);
                  if (Math.abs(roll) > 1e-6)
                    out.push(
                      <Arrow key="r" from={p} to={{ x: p.x + roll * Math.cos(dir) * VPX, y: p.y - roll * Math.sin(dir) * VPX }} color={C.grad} width={2.6} head={8} />,
                    );
                  if (Math.abs(a.slip) > 1e-6)
                    out.push(
                      <Arrow key="s" from={p} to={{ x: p.x - a.slip * Math.sin(dir) * VPX, y: p.y - a.slip * Math.cos(dir) * VPX }} color={C.b} width={2.6} head={8} />,
                    );
                }
                return <g key={i}>{out}</g>;
              })}
            <circle cx={0} cy={0} r={3} fill={C.ink} />
          </g>
          <Label x={14} y={H - 12} anchor="start" color={C.ink3} size={12}>
            the front of the robot is up
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}

function BaseBody({ base }: { base: Base }) {
  const fill = C.surface;
  if (base.body === "disc")
    return (
      <g>
        <circle cx={0} cy={0} r={0.22 * PX} fill={fill} stroke={C.ink} strokeWidth={2.2} />
        <line x1={0.08 * PX} y1={0} x2={0.2 * PX} y2={0} stroke={C.ink} strokeWidth={2.2} strokeLinecap="round" />
      </g>
    );
  if (base.body === "tri") {
    const pts = [90, 210, 330].map((a) => `${0.27 * PX * Math.cos(rad(a + 60))},${-0.27 * PX * Math.sin(rad(a + 60))}`).join(" ");
    return (
      <g>
        <polygon points={pts} fill={fill} stroke={C.ink} strokeWidth={2.2} strokeLinejoin="round" />
        <line x1={0.06 * PX} y1={0} x2={0.16 * PX} y2={0} stroke={C.ink} strokeWidth={2.2} strokeLinecap="round" />
      </g>
    );
  }
  if (base.body === "car")
    return (
      <g>
        <rect x={-0.27 * PX} y={-0.15 * PX} width={0.58 * PX} height={0.3 * PX} rx={10} fill={fill} stroke={C.ink} strokeWidth={2.2} />
        <path d={`M${0.13 * PX} ${-0.11 * PX} Q${0.19 * PX} 0 ${0.13 * PX} ${0.11 * PX}`} fill="none" stroke={C.ink} strokeWidth={1.6} opacity={0.7} />
      </g>
    );
  return (
    <g>
      <rect x={-0.24 * PX} y={-0.17 * PX} width={0.48 * PX} height={0.34 * PX} rx={8} fill={fill} stroke={C.ink} strokeWidth={2.2} />
      <line x1={0.1 * PX} y1={0} x2={0.21 * PX} y2={0} stroke={C.ink} strokeWidth={2.2} strokeLinecap="round" />
    </g>
  );
}
