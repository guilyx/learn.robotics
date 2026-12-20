"use client";

import { useMemo, useRef, useState } from "react";
import {
  Arrow,
  Axes,
  HatchDefs,
  Label,
  Readout,
  Segmented,
  Slider,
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
import { C } from "@/lib/palette";
import { ArmBase, ArmChain, Grid, rnd, rpt, TargetMark, Workspace } from "./ArmParts";
import { LINKS3, chain, chainJacobian, deg, handOf, ikStep, rad, type Method } from "./ik";

/**
 * Iterative IK on a three-link arm. Each step: measure the error from hand to target, turn the
 * joints a little using the Jacobian, repeat. Compare the Jacobian transpose, the pseudo-inverse,
 * damped least squares and (optionally) cyclic coordinate descent.
 */

const W = 560;
const H = 380;
const PX = 88;
const OX = 196;
const OY = 196;
const toX = (x: number) => rnd(OX + x * PX);
const toY = (y: number) => rnd(OY - y * PX);
const REACH = LINKS3.reduce((a, b) => a + b, 0);
const TOL = 0.001; // m
const MAX_STEPS = 300;
const RATE = 12; // steps per second when running

const STARTS = {
  bent: [rad(20), rad(30), rad(30)],
  straight: [rad(10), rad(2), rad(2)],
};

const NAMES: Record<Method, string> = {
  transpose: "Transpose",
  pinv: "Pseudo-inverse",
  dls: "Damped",
  ccd: "CCD",
};

// error-vs-step plot, right of the arm
const PLOT = { x0: 410, x1: 545, y0: 248, y1: 92 };

export function IterativeIK({
  method = "transpose",
  methods = "transpose,pinv,dls",
  start = "bent",
  tx = -0.5,
  ty = 0.9,
}: {
  method?: Method;
  methods?: string;
  start?: "bent" | "straight";
  tx?: number;
  ty?: number;
}) {
  const options = String(methods)
    .split(",")
    .map((m) => m.trim())
    .filter((m): m is Method => m in NAMES);
  const start0 = STARTS[start === "straight" ? "straight" : "bent"];
  const [m, setM] = useState<Method>(method);
  const [alpha, setAlpha] = useState(0.3);
  const [lambda, setLambda] = useState(0.5);
  const [target, setTarget] = useState({ x: Number(tx), y: Number(ty) });
  const [thetas, setThetas] = useState<number[]>(start0);
  const [errors, setErrors] = useState<number[]>([]);
  const [trail, setTrail] = useState<{ x: number; y: number }[]>([]);
  const [lastTurn, setLastTurn] = useState<number | null>(null);
  const [status, setStatus] = useState<"idle" | "running" | "done" | "stuck" | "gave-up">("idle");
  const acc = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();

  const param = m === "transpose" ? alpha : lambda;
  const pts = chain(thetas, LINKS3);
  const hand = pts[pts.length - 1];
  const err = Math.hypot(target.x - hand.x, target.y - hand.y);
  const steps = Math.max(0, errors.length - 1);

  /** Take one step from `th`; returns the new angles and how the run should continue. */
  const advance = (th: number[], count: number) => {
    const before = handOf(th, LINKS3);
    const e0 = Math.hypot(target.x - before.x, target.y - before.y);
    const next = ikStep(m, th, LINKS3, target, param);
    const turn = Math.max(...next.map((t, i) => Math.abs(t - th[i])));
    const h = handOf(next, LINKS3);
    const e = Math.hypot(target.x - h.x, target.y - h.y);
    let s: typeof status = "running";
    if (e < TOL) s = "done";
    else if (Math.abs(e - e0) < 1e-6 && turn < 1e-2) s = "stuck"; // no longer getting any closer
    else if (count + 1 >= MAX_STEPS) s = "gave-up";
    return { next, turn, h, e, s };
  };

  const doSteps = (n: number) => {
    let th = thetas;
    let count = steps;
    const es: number[] = errors.length ? [] : [err];
    const tr: { x: number; y: number }[] = errors.length ? [] : [hand];
    let turn = 0;
    let s: typeof status = "running";
    for (let i = 0; i < n && s === "running"; i++) {
      const r = advance(th, count);
      th = r.next;
      turn = r.turn;
      es.push(r.e);
      tr.push(r.h);
      s = r.s;
      count++;
    }
    setThetas(th);
    setErrors((old) => [...old, ...es]);
    setTrail((old) => [...old, ...tr].slice(-MAX_STEPS - 1));
    setLastTurn(turn);
    return s;
  };

  useAnimationFrame((dt) => {
    acc.current += dt;
    if (acc.current < 1 / RATE) return;
    acc.current = 0;
    const s = doSteps(1);
    if (s !== "running") setStatus(s);
  }, status === "running" && inView);

  const clear = (th: number[]) => {
    setThetas(th);
    setErrors([]);
    setTrail([]);
    setLastTurn(null);
    setStatus("idle");
    acc.current = 0;
  };

  const drag = useSvgDrag(svg, (p) => {
    setTarget({ x: (clamp(p.x, 14, PLOT.x0 - 58) - OX) / PX, y: (OY - clamp(p.y, 14, H - 14)) / PX });
    setErrors([]);
    setTrail([]);
    setLastTurn(null);
    setStatus("idle");
  });

  const run = () => {
    if (status === "running") {
      setStatus("idle");
      return;
    }
    if (status !== "idle") return;
    if (reduced) {
      setStatus(doSteps(MAX_STEPS));
      return;
    }
    setStatus("running");
  };

  const step = () => {
    if (status === "done" || status === "stuck" || status === "gave-up") return;
    setStatus((s) => (s === "running" ? "idle" : s));
    const s = doSteps(1);
    if (s !== "running") setStatus(s);
  };

  // plot scales
  const xMax = Math.max(20, Math.ceil(steps / 10) * 10);
  const yMax = useMemo(() => {
    const top = Math.max(0.5, err, ...errors);
    return top <= 1 ? 1 : Math.ceil(top);
  }, [errors, err]);
  const PXs = scaleLinear([0, xMax], [PLOT.x0, PLOT.x1]);
  const PYs = scaleLinear([0, yMax], [PLOT.y0, PLOT.y1]);

  const J = chainJacobian(thetas, LINKS3);
  const statusText =
    status === "done"
      ? `${steps} ✓ reached`
      : status === "stuck"
        ? `${steps} · as close as it gets`
        : status === "gave-up"
          ? `${steps} · gave up`
          : `${steps}`;

  return (
    <VizFrame
      title="Reach by small steps"
      hint="Drag the target · Step or Run"
      readouts={
        <>
          <Readout label="steps" value={statusText} color={status === "done" ? C.good : status === "gave-up" ? C.b : C.ink} big />
          <Readout label="hand to target" value={err < 0.01 ? `${(err * 1000).toFixed(1)} mm` : `${err.toFixed(2)} m`} color={C.b} />
          {lastTurn !== null && (
            <Readout label="biggest joint turn, last step" value={`${deg(lastTurn).toFixed(lastTurn < rad(1) ? 2 : 0)}°`} color={lastTurn > rad(45) ? C.b : C.ink} />
          )}
        </>
      }
      controls={
        <>
          {options.length > 1 && (
            <Segmented
              label="Method"
              options={options.map((o) => ({ value: o, label: NAMES[o] }))}
              value={m}
              onChange={(v) => {
                setM(v);
                clear(start0);
              }}
            />
          )}
          {m === "transpose" && (
            <Slider label="Step size α" value={alpha} min={0.05} max={1.5} step={0.05} onChange={(v) => { setAlpha(v); clear(start0); }} format={(v) => v.toFixed(2)} />
          )}
          {m === "dls" && (
            <Slider label="Damping λ" value={lambda} min={0.05} max={1} step={0.05} onChange={(v) => { setLambda(v); clear(start0); }} format={(v) => v.toFixed(2)} />
          )}
          <div className="flex flex-wrap items-end gap-2">
            <VizButton onClick={step} disabled={status === "done" || status === "stuck" || status === "gave-up"}>
              Step
            </VizButton>
            <VizButton variant="primary" onClick={run} disabled={status === "done" || status === "stuck" || status === "gave-up"}>
              {status === "running" ? "Pause" : "Run"}
            </VizButton>
            <VizButton onClick={() => clear(start0)}>Reset</VizButton>
          </div>
        </>
      }
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A three-link arm stepping its hand towards a target">
          <HatchDefs id={ids.hatch} />
          <Grid W={PLOT.x0 - 46} H={H} ox={OX} oy={OY} step={PX / 2} />
          <Workspace cx={OX} cy={OY} rIn={0} rOut={REACH * PX} />

          {/* hand positions, one per step */}
          {trail.length > 1 && (
            <path
              d={trail.map((p, i) => `${i ? "L" : "M"}${toX(p.x).toFixed(1)} ${toY(p.y).toFixed(1)}`).join(" ")}
              fill="none"
              stroke={C.signal}
              strokeWidth={1.2}
              opacity={0.6}
            />
          )}
          {trail.slice(-60).map((p, i) => (
            <circle key={i} cx={toX(p.x)} cy={toY(p.y)} r={2.6} fill={C.signal} opacity={0.55} />
          ))}

          <line x1={toX(hand.x)} y1={toY(hand.y)} x2={toX(target.x)} y2={toY(target.y)} stroke={C.b} strokeWidth={2} strokeDasharray="4 4" />
          <ArmBase x={OX} y={OY} hatchId={ids.hatch} />
          <ArmChain pts={pts.map((p) => ({ x: toX(p.x), y: toY(p.y) }))} />

          {/* the direction the transpose method pushes the hand: J Jᵀ e */}
          {m === "transpose" && err > 0.02 && (() => {
            const ex = target.x - hand.x;
            const ey = target.y - hand.y;
            let vx = 0;
            let vy = 0;
            for (const c of J) {
              const d = c.x * ex + c.y * ey;
              vx += c.x * d;
              vy += c.y * d;
            }
            const n = Math.hypot(vx, vy);
            if (n < 1e-6) return null;
            return <Arrow from={{ x: toX(hand.x), y: toY(hand.y) }} to={rpt({ x: toX(hand.x) + (vx / n) * 34, y: toY(hand.y) - (vy / n) * 34 })} color={C.grad} width={2.6} head={9} />;
          })()}

          <g {...drag.handlers}>
            <circle cx={toX(target.x)} cy={toY(target.y)} r={22} fill="transparent" />
            <TargetMark x={toX(target.x)} y={toY(target.y)} active={drag.dragging} />
          </g>

          {/* error vs step */}
          <line x1={PLOT.x0 - 46} x2={PLOT.x0 - 46} y1={16} y2={H - 16} stroke={C.line} />
          <text x={PLOT.x0 - 30} y={PLOT.y1 - 26} fontSize={12} fontWeight={600} fill={C.ink}>
            Hand to target (m)
          </text>
          <Axes x={PXs} y={PYs} xTicks={[0, xMax / 2, xMax]} yTicks={[0, yMax / 2, yMax]} xLabel="step" grid={false} format={(v) => String(v)} />
          {errors.length > 1 && (
            <path
              d={errors.map((e, i) => `${i ? "L" : "M"}${PXs(Math.min(i, xMax)).toFixed(1)} ${PYs(Math.min(e, yMax)).toFixed(1)}`).join(" ")}
              fill="none"
              stroke={C.b}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          )}
          {errors.length > 0 && <circle cx={rnd(PXs(Math.min(steps, xMax)))} cy={rnd(PYs(Math.min(errors[errors.length - 1], yMax)))} r={3.5} fill={C.b} />}
        </svg>
      </div>
    </VizFrame>
  );
}
