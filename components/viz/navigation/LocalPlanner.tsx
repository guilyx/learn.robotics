"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Legend,
  Readout,
  RobotGlyph,
  Slider,
  VizButton,
  VizFrame,
  clamp,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import type { Pose } from "@/lib/sim";
import { GoalTarget, polyline } from "./parts";
import { DWA_DEFAULTS, dwaDecide, gapToCircles, type Circle, type Weights } from "./nav";

/**
 * The dynamic window approach. Every 0.25 s the robot tries 55 (v, ω) pairs it can reach from its
 * current speed, simulates each for 2 s, throws away the ones that hit something, scores the rest
 * and drives the best. Drag the obstacles, change the weights, press Drive.
 */

const W = 560;
const PX = 70;
const FW = 8;
const FH = 3.6;
const TOP = 12;
const X = scaleLinear([0, FW], [0, FW * PX]);
const Y = scaleLinear([0, FH], [TOP + FH * PX, TOP]);
const PANEL = TOP + FH * PX + 24;
const VX = scaleLinear([-1.6, 1.6], [72, 288]);
const VY = scaleLinear([0, 0.8], [PANEL + 118, PANEL + 14]);
const H = PANEL + 172;

const CFG = DWA_DEFAULTS;
export const DWA_START: Pose = { x: 0.7, y: 1.8, theta: 0 };
export const DWA_GOAL = { x: 7.0, y: 1.8 };
export const DWA_OBSTACLES: Circle[] = [
  { x: 2.6, y: 1.9, r: 0.3 },
  { x: 4.2, y: 1.0, r: 0.3 },
  { x: 5.3, y: 2.4, r: 0.3 },
];
const V0 = 0.4;
/** Three obstacles in a line across the corridor: the gaps by the walls fit the robot, but DWA gets stuck. */
const WALL_OF_THREE: Circle[] = [
  { x: 3.6, y: 0.9, r: 0.3 },
  { x: 3.6, y: 1.8, r: 0.3 },
  { x: 3.6, y: 2.7, r: 0.3 },
];

type Sim = { pose: Pose; v: number; w: number; t: number; acc: number; minClear: number; status: "ready" | "driving" | "arrived" | "braking" | "stuck"; trail: Pose[]; lastProgress: number; bestDist: number };

const fresh = (): Sim => ({ pose: DWA_START, v: V0, w: 0, t: 0, acc: 0, minClear: Infinity, status: "ready", trail: [DWA_START], lastProgress: 0, bestDist: Infinity });

function gapFn(obs: Circle[]) {
  const g = gapToCircles(obs);
  return (p: { x: number; y: number }) => Math.min(g(p), p.y, FH - p.y, p.x, FW - p.x);
}

function Bar({ y, label, value, weight, color }: { y: number; label: ReactNode; value: number; weight: number; color: string }) {
  const x0 = 400;
  const w = 104;
  return (
    <g>
      <text x={x0 - 8} y={y + 4} textAnchor="end" fontSize={12} fill={C.ink2}>
        {label}
      </text>
      <rect x={x0} y={y - 6} width={w} height={12} rx={3} fill={C.surface2} />
      <rect x={x0} y={y - 6} width={Math.max(0, Math.min(1, value)) * w} height={12} rx={3} fill={color} />
      <text x={x0 + w + 6} y={y + 4} fontSize={11.5} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
        {`${value.toFixed(2)}×${weight}`}
      </text>
    </g>
  );
}

export function LocalPlanner() {
  const [wts, setWts] = useState<Weights>({ progress: 1, clearance: 1, speed: 1 });
  const [obs, setObs] = useState<Circle[]>(DWA_OBSTACLES);
  const [sim, setSim] = useState<Sim>(fresh);
  const [running, setRunning] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();

  const moveObs = (k: number) => (p: { x: number; y: number }) =>
    setObs((o) => o.map((q, i) => (i === k ? { ...q, x: clamp(X.invert(p.x), 0.4, FW - 0.4), y: clamp(Y.invert(p.y), 0.35, FH - 0.35) } : q)));
  const d0 = useSvgDrag(svg, moveObs(0));
  const d1 = useSvgDrag(svg, moveObs(1));
  const d2 = useSvgDrag(svg, moveObs(2));
  const drags = [d0, d1, d2];

  const gap = useMemo(() => gapFn(obs), [obs]);
  const decision = useMemo(() => dwaDecide(sim.pose, sim.v, sim.w, DWA_GOAL, gap, wts, CFG), [sim.pose, sim.v, sim.w, gap, wts]);

  useAnimationFrame((dt) => {
    setSim((s) => {
      if (s.status === "arrived" || s.status === "stuck") return s;
      let { pose, v, w, t, acc, minClear, trail, lastProgress, bestDist } = s;
      let status: Sim["status"] = s.status;
      acc += dt;
      const step = 0.05;
      while (acc >= step) {
        acc -= step;
        // decide at the start of every control period
        if (Math.round(t / step) % Math.round(CFG.period / step) === 0) {
          const d = dwaDecide(pose, v, w, DWA_GOAL, gap, wts, CFG);
          if (d.best < 0) {
            v = Math.max(0, v - CFG.aV * CFG.period);
            w = 0;
            status = "braking";
          } else {
            v = d.cands[d.best].v;
            w = d.cands[d.best].w;
            status = "driving";
          }
        }
        pose = { x: pose.x + v * Math.cos(pose.theta) * step, y: pose.y + v * Math.sin(pose.theta) * step, theta: pose.theta + w * step };
        t += step;
        minClear = Math.min(minClear, gap(pose) - CFG.robotR);
        if (trail.length === 0 || Math.round(t / step) % 2 === 0) trail = [...trail, pose];
        const dg = Math.hypot(DWA_GOAL.x - pose.x, DWA_GOAL.y - pose.y);
        if (dg < bestDist - 0.05) {
          bestDist = dg;
          lastProgress = t;
        }
        if (dg < CFG.goalTol) {
          status = "arrived";
          v = 0;
          w = 0;
          break;
        }
        if (t - lastProgress > 8) {
          status = "stuck";
          v = 0;
          w = 0;
          break;
        }
      }
      return { pose, v, w, t, acc, minClear, status, trail, lastProgress, bestDist };
    });
  }, running && inView && sim.status !== "arrived" && sim.status !== "stuck");

  const best = decision.best >= 0 ? decision.cands[decision.best] : null;
  const totals = decision.cands.filter((c) => !c.collides).map((c) => c.total);
  const lo = Math.min(...totals);
  const hi = Math.max(...totals);
  const win = decision.win;
  const done = sim.status === "arrived" || sim.status === "stuck";

  const reset = () => {
    setRunning(false);
    setSim(fresh());
    setObs(DWA_OBSTACLES);
  };

  const status =
    sim.status === "arrived"
      ? { text: `reached the goal in ${sim.t.toFixed(1)} s`, color: C.good }
      : sim.status === "stuck"
        ? { text: "stuck: no arc makes progress", color: C.b }
        : sim.status === "braking"
          ? { text: "no safe arc: braking", color: C.b }
          : { text: `${decision.cands.filter((c) => c.collides).length} of ${decision.cands.length} arcs collide`, color: C.ink };

  return (
    <VizFrame
      title="The dynamic window approach"
      hint="Drag the obstacles · press Drive"
      readouts={
        <>
          <Readout label="now" value={status.text} color={status.color} big />
          {sim.t > 0 && <Readout label="closest pass" value={`${Math.max(0, sim.minClear).toFixed(2)} m`} color={sim.minClear < 0.08 ? C.b : C.ink} />}
        </>
      }
      controls={
        <>
          <Slider label="Weight on progress to the goal" value={wts.progress} min={0} max={3} step={0.5} onChange={(v) => setWts((w) => ({ ...w, progress: v }))} format={(v) => v.toFixed(1)} />
          <Slider label="Weight on clearance" value={wts.clearance} min={0} max={3} step={0.5} onChange={(v) => setWts((w) => ({ ...w, clearance: v }))} format={(v) => v.toFixed(1)} />
          <Slider label="Weight on speed" value={wts.speed} min={0} max={3} step={0.5} onChange={(v) => setWts((w) => ({ ...w, speed: v }))} format={(v) => v.toFixed(1)} />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              disabled={done}
              onClick={() => setRunning((r) => !r)}
            >
              {running && !done ? "Pause" : sim.t > 0 ? "Resume" : "Drive"}
            </VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
            <VizButton
              onClick={() => {
                reset();
                setObs(WALL_OF_THREE);
              }}
            >
              Build a wall
            </VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "chosen arc", shape: "line" },
            { color: mix(C.signal, 0.35), label: "other safe arcs (darker = better score)", shape: "line" },
            { color: C.b, label: "arcs that collide", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none" role="img" aria-label="A robot in a corridor with obstacles, a fan of candidate arcs, and a plot of the speeds it can choose">
          <HatchDefs id={ids.hatch} />
          <rect x={X(0)} y={Y(FH)} width={FW * PX} height={FH * PX} fill={C.surface} />
          <rect x={X(0)} y={Y(FH) - 10} width={FW * PX} height={10} fill={`url(#${ids.hatch})`} />
          <rect x={X(0)} y={Y(0)} width={FW * PX} height={10} fill={`url(#${ids.hatch})`} />
          <line x1={X(0)} x2={X(FW)} y1={Y(FH)} y2={Y(FH)} stroke={C.ink2} strokeWidth={1.5} />
          <line x1={X(0)} x2={X(FW)} y1={Y(0)} y2={Y(0)} stroke={C.ink2} strokeWidth={1.5} />

          {/* candidate arcs */}
          {decision.cands.map((c, i) =>
            i === decision.best ? null : (
              <path
                key={i}
                d={polyline(c.traj.map((p) => ({ x: X(p.x), y: Y(p.y) })))}
                fill="none"
                stroke={c.collides ? C.b : mix(C.signal, 0.15 + (hi > lo ? (0.6 * (c.total - lo)) / (hi - lo) : 0.4))}
                strokeWidth={c.collides ? 1.1 : 1.4}
                opacity={c.collides ? 0.7 : 1}
              />
            ),
          )}
          {best && <path d={polyline(best.traj.map((p) => ({ x: X(p.x), y: Y(p.y) })))} fill="none" stroke={C.signal} strokeWidth={3.2} strokeLinecap="round" />}
          {sim.trail.length > 1 && <path d={polyline(sim.trail.map((p) => ({ x: X(p.x), y: Y(p.y) })))} fill="none" stroke={C.ink} strokeWidth={1.6} strokeDasharray="1 4" strokeLinecap="round" />}

          <GoalTarget x={X(DWA_GOAL.x)} y={Y(DWA_GOAL.y)} r={10} />
          {obs.map((o, i) => (
            <g key={i} {...drags[i].handlers}>
              <circle cx={X(o.x)} cy={Y(o.y)} r={o.r * PX + 8} fill="transparent" />
              <circle cx={X(o.x)} cy={Y(o.y)} r={o.r * PX} fill={C.surface2} />
              <circle cx={X(o.x)} cy={Y(o.y)} r={o.r * PX} fill={`url(#${ids.hatch})`} stroke={drags[i].dragging ? C.b : C.ink2} strokeWidth={1.6} />
            </g>
          ))}
          <RobotGlyph x={X(sim.pose.x)} y={Y(sim.pose.y)} theta={sim.pose.theta} r={CFG.robotR * PX - 3} />

          {/* velocity space */}
          <Axes x={VX} y={VY} xTicks={[-1.6, -0.8, 0, 0.8, 1.6]} yTicks={[0, 0.4, 0.8]} xLabel="Turn rate ω (rad/s)" yLabel="v (m/s)" grid={false} />
          <rect x={VX(-1.6)} y={VY(0.8)} width={VX(1.6) - VX(-1.6)} height={VY(0) - VY(0.8)} fill="none" stroke={C.lineStrong} strokeDasharray="2 3" />
          <rect x={VX(win.wLo)} y={VY(win.vHi)} width={VX(win.wHi) - VX(win.wLo)} height={VY(win.vLo) - VY(win.vHi)} fill={mix(C.signal, 0.06)} stroke={C.signal} strokeWidth={1.2} strokeDasharray="4 3" />
          {decision.cands.map((c, i) => (
            <circle
              key={i}
              cx={VX(c.w)}
              cy={VY(c.v)}
              r={i === decision.best ? 5 : 3}
              fill={c.collides ? C.b : i === decision.best ? C.signal : mix(C.signal, 0.2 + (hi > lo ? (0.6 * (c.total - lo)) / (hi - lo) : 0.4))}
              stroke={C.surface}
              strokeWidth={0.8}
            />
          ))}
          <circle cx={VX(sim.w)} cy={VY(sim.v)} r={4} fill="none" stroke={C.ink} strokeWidth={1.5} />
          <Label x={VX(win.wHi) + 6} y={VY(win.vHi) + 4} anchor="start" color={C.signal} size={11}>
            window
          </Label>

          {/* score of the chosen arc */}
          <text x={400} y={PANEL + 22} textAnchor="middle" fontSize={12} fontWeight={600} fill={C.ink}>
            chosen arc
          </text>
          {best ? (
            <>
              <Bar y={PANEL + 46} label="progress" value={best.progress} weight={wts.progress} color={C.a} />
              <Bar y={PANEL + 72} label="clearance" value={best.clearance} weight={wts.clearance} color={C.ink3} />
              <Bar y={PANEL + 98} label="speed" value={best.speed} weight={wts.speed} color={C.grad} />
              <text x={400} y={PANEL + 128} textAnchor="middle" fontSize={12} fill={C.ink2} fontFamily="var(--font-geist-mono), monospace">
                {`score ${best.total.toFixed(2)}`}
              </text>
            </>
          ) : (
            <text x={400} y={PANEL + 70} textAnchor="middle" fontSize={12} fill={C.b}>
              none is safe
            </text>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
