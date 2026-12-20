"use client";

import { useRef, useState } from "react";
import {
  Arrow,
  HatchDefs,
  Label,
  Readout,
  Segmented,
  VizButton,
  VizFrame,
  useAnimationFrame,
  useInView,
  useSvgIds,
} from "@/components/viz/kit";
import { C, withAlpha } from "@/lib/palette";
import { ArmBase, ArmChain, Grid, rnd, Workspace } from "./ArmParts";
import { REACH_IN, REACH_OUT, deg, fk2, fmtDeg, jac2, rad, solve2, velocityEllipse } from "./ik";

/**
 * Steer the hand in a straight line at a steady speed. Each moment the arm works out the joint
 * speeds that make that hand velocity (it inverts the Jacobian). Near a straight or folded arm
 * those speeds shoot up past what the motors can do, and the hand slows to a crawl.
 */

const W = 560;
const H = 360;
const PX = 100;
const OX = 175;
const OY = 175;
const toX = (x: number) => rnd(OX + x * PX);
const toY = (y: number) => rnd(OY - y * PX);
const V = 0.25; // m/s, the hand speed you ask for
const MAX_W = 1; // rad/s, the fastest either joint motor can turn
const DT = 1 / 120;
const START = { t1: rad(-40), t2: rad(110) };
const DIRS = { right: [1, 0], up: [0, 1], left: [-1, 0], down: [0, -1] } as const;
type Dir = keyof typeof DIRS;

// bar chart of joint speeds
const BX = 382;
const BW = 148;
const BAR_MAX = 3 * MAX_W;
const bx = (w: number) => rnd(BX + (Math.min(Math.abs(w), BAR_MAX) / BAR_MAX) * BW);

export function SteerTheHand() {
  const [dir, setDir] = useState<Dir>("right");
  const [q, setQ] = useState(START);
  const [trail, setTrail] = useState<{ x: number; y: number }[]>([]);
  const [running, setRunning] = useState(false);
  const [stuck, setStuck] = useState(false);
  const acc = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();

  const need = (s: { t1: number; t2: number }) => {
    const [vx, vy] = DIRS[dir];
    return solve2(jac2(s.t1, s.t2), [V * vx, V * vy]) ?? [Infinity, Infinity];
  };

  useAnimationFrame((dt) => {
    acc.current += dt;
    let s = q;
    let moved = false;
    let hitSingular = false;
    while (acc.current >= DT && !hitSingular) {
      acc.current -= DT;
      const w = need(s);
      const peak = Math.max(Math.abs(w[0]), Math.abs(w[1]));
      if (!isFinite(peak)) break;
      const scale = peak > MAX_W ? MAX_W / peak : 1; // the motors can only go so fast
      const next = { t1: s.t1 + w[0] * scale * DT, t2: s.t2 + w[1] * scale * DT };
      if (Math.sin(s.t2) * Math.sin(next.t2) <= 0) {
        // the elbow would pass straight (or folded): stop just short of it
        const edge = Math.round(s.t2 / Math.PI) * Math.PI;
        next.t2 = edge + Math.sign(s.t2 - edge) * rad(0.5);
        hitSingular = true;
      }
      s = next;
      moved = true;
    }
    if (hitSingular) {
      setStuck(true);
      setRunning(false);
    }
    if (!moved) return;
    setQ(s);
    const h = fk2(s.t1, s.t2).hand;
    setTrail((tr) => {
      const last = tr[tr.length - 1];
      if (last && Math.hypot(last.x - h.x, last.y - h.y) < 0.01) return tr;
      return [...tr.slice(-400), h];
    });
    // stop if the hand has left the picture
    if (toX(h.x) < 10 || toX(h.x) > BX - 30 || toY(h.y) < 10 || toY(h.y) > H - 10) setRunning(false);
  }, running && inView);

  const reset = () => {
    setRunning(false);
    setStuck(false);
    setQ(START);
    setTrail([]);
    acc.current = 0;
  };

  const { elbow, hand } = fk2(q.t1, q.t2);
  const S = { x: OX, y: OY };
  const E = { x: toX(elbow.x), y: toY(elbow.y) };
  const Hd = { x: toX(hand.x), y: toY(hand.y) };
  const w = need(q);
  const peak = Math.max(Math.abs(w[0]), Math.abs(w[1]));
  const over = peak > MAX_W;
  const actual = over ? (V * MAX_W) / peak : V;
  const el = velocityEllipse(jac2(q.t1, q.t2));
  const k = 0.35 * PX; // ellipse: every hand velocity for joint speeds of combined size 0.35 rad/s
  const [vx, vy] = DIRS[dir];
  const fmtW = (x: number) => (Math.abs(x) > 99 ? "> 99" : Math.abs(x).toFixed(2));

  const bar = (y: number, label: string, value: number) => {
    const bad = Math.abs(value) > MAX_W;
    return (
      <g>
        <text x={BX} y={y - 8} fontSize={12} fill={C.ink2}>
          {label}
        </text>
        <rect x={BX} y={y} width={BW} height={14} rx={3} fill={C.surface2} stroke={C.line} />
        <rect x={BX} y={y} width={bx(value) - BX} height={14} rx={3} fill={bad ? C.b : C.signal} />
        <line x1={bx(MAX_W)} x2={bx(MAX_W)} y1={y - 4} y2={y + 18} stroke={C.ink} strokeWidth={1.5} />
        {Math.abs(value) > BAR_MAX && <path d={`M${BX + BW + 3} ${y} l8 7 l-8 7 Z`} fill={C.b} />}
        <text x={BX + BW} y={y + 30} textAnchor="end" fontSize={11} fill={bad ? C.b : C.ink3} fontFamily="var(--font-geist-mono), monospace">
          {`${fmtW(value)} rad/s`}
        </text>
      </g>
    );
  };

  return (
    <VizFrame
      title="Steer the hand in a straight line"
      hint="Pick a direction, then press Go"
      readouts={
        <>
          <Readout label="θ2" value={fmtDeg(q.t2)} color={C.signal} />
          <Readout label="hand speed" value={`${actual.toFixed(2)} m/s`} color={over ? C.b : C.gradInk} big />
        </>
      }
      controls={
        <>
          <Segmented
            label="Move the hand"
            options={[
              { value: "right", label: "Right" },
              { value: "up", label: "Up" },
              { value: "left", label: "Left" },
              { value: "down", label: "Down" },
            ]}
            value={dir}
            onChange={(v) => {
              setDir(v);
              setRunning(false);
              setStuck(false);
            }}
          />
          <div className="flex items-end gap-2">
            <VizButton variant="primary" disabled={stuck} onClick={() => setRunning((r) => !r)}>
              {running ? "Pause" : "Go"}
            </VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
        </>
      }
      caption={`You ask for ${V} m/s. Each joint motor tops out at ${MAX_W} rad/s; when a joint would need more, both slow down together and the hand falls behind.`}
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-link arm steering its hand in a straight line, with the joint speeds it needs">
          <HatchDefs id={ids.hatch} />
          <Grid W={BX - 24} H={H} ox={OX} oy={OY} step={PX / 2} />
          <Workspace cx={OX} cy={OY} rIn={REACH_IN * PX} rOut={REACH_OUT * PX} />
          {trail.length > 1 && (
            <path
              d={trail.map((p, i) => `${i ? "L" : "M"}${toX(p.x).toFixed(1)} ${toY(p.y).toFixed(1)}`).join(" ")}
              fill="none"
              stroke={C.signal}
              strokeWidth={2}
              strokeDasharray="2 4"
            />
          )}
          <ellipse
            cx={Hd.x}
            cy={Hd.y}
            rx={rnd(Math.max(el.big * k, 0.8))}
            ry={rnd(Math.max(el.small * k, 0.8))}
            transform={`rotate(${rnd(-deg(el.angle))} ${Hd.x} ${Hd.y})`}
            fill={withAlpha(C.grad, 0.2)}
            stroke={C.grad}
            strokeWidth={1.4}
          />
          <ArmBase x={OX} y={OY} hatchId={ids.hatch} />
          <ArmChain pts={[S, E, Hd]} />
          <Arrow from={Hd} to={{ x: Hd.x + vx * 46, y: Hd.y - vy * 46 }} color={C.grad} width={3} head={10} />
          {stuck && (
            <Label x={rnd((BX - 24) / 2)} y={H - 16} color={C.b} weight={600} size={13}>
              {Math.cos(q.t2) > 0 ? "Stuck: the arm is straight" : "Stuck: the arm is folded"}
            </Label>
          )}

          <line x1={BX - 16} x2={BX - 16} y1={16} y2={H - 16} stroke={C.line} />
          <text x={BX} y={34} fontSize={12} fontWeight={600} fill={C.ink}>
            Joint speed needed
          </text>
          {bar(70, "shoulder", w[0])}
          {bar(140, "elbow", w[1])}
          <Label x={BX} y={196} anchor="start" color={C.ink2} size={11}>
            {`| = motor limit, ${MAX_W} rad/s`}
          </Label>
          {over && (
            <Label x={BX} y={226} anchor="start" color={C.b} weight={600} size={12}>
              {`needs ${peak / MAX_W > 99 ? "over 99" : (peak / MAX_W).toFixed(1)}× the limit`}
            </Label>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
