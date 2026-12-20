"use client";

import { useRef, useState } from "react";
import {
  Arrow,
  HatchDefs,
  Label,
  Readout,
  Slider,
  VizButton,
  VizFrame,
  clamp,
  useAnimationFrame,
  useInView,
  useSvgDrag,
  useSvgIds,
  useReadableFontSize,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { capturePoint, lipm, omegaOf, rnd } from "./legged";
import { ComMark } from "./parts";

/**
 * Push a walking robot (a linear inverted pendulum, centre of mass 0.8 m up) and catch it with
 * one step. The capture point, x + v/ω₀, is drawn on the ground and moves with the speed. Step
 * exactly there and the robot comes to rest over its new foot; short of it, it keeps falling
 * forwards; past it, it falls back. Shown at 0.3× speed so there's time to react.
 */

const W = 560;
const H = 262;
const PX = 170; // pixels per metre, the same on x and y
const GROUND = H - 40;
const HEIGHT = 0.8;
const OMEGA = omegaOf(HEIGHT);
const REACH = 0.6; // how far from the centre of mass a foot can be, horizontally
const SLOW = 0.3;
const SIM_DT = 1 / 240;

type Status = "standing" | "falling" | "caught" | "fell";
type State = { x: number; v: number; p: number; status: Status; cam: number; prevFoot: number | null };

const initial = (): State => ({ x: 0, v: 0, p: 0, status: "standing", cam: -1.2, prevFoot: null });

export function CapturePoint({ push: push0 = 0.6 }: { push?: number }) {
  // The simulation lives in a ref (so a step is applied exactly once per frame, even when React
  // re-runs state updaters in development) and is copied to state for drawing.
  const sim = useRef<State>(initial());
  const [s, setS] = useState<State>(initial);
  const [push, setPush] = useState(Number(push0));
  const [plan, setPlan] = useState<number | null>(null); // where you're dragging the next foot (world x)
  const acc = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 18);
  const commit = (next: State) => {
    sim.current = next;
    setS(next);
  };

  const SX = (x: number) => (x - s.cam) * PX;
  const xi = capturePoint(s.x, s.v, OMEGA);

  /** Put the next foot down at `target`, or (with null) exactly on the capture point right now. */
  const stepTo = (target: number | null) => {
    const st = sim.current;
    if (st.status === "fell") return;
    const p = clamp(target ?? capturePoint(st.x, st.v, OMEGA), st.x - REACH, st.x + REACH);
    const balanced = Math.abs(st.x - p) < 0.003 && Math.abs(st.v) < 0.003;
    commit({ ...st, prevFoot: st.p, p, status: balanced ? st.status : "falling" });
  };

  const planRef = useRef<number | null>(null);
  const drag = useSvgDrag(
    svg,
    (pt) => {
      const st = sim.current;
      const fx = clamp(pt.x / PX + st.cam, st.x - REACH, st.x + REACH);
      planRef.current = fx;
      setPlan(fx);
    },
    () => {
      if (planRef.current !== null) stepTo(planRef.current);
      planRef.current = null;
      setPlan(null);
    },
  );

  const running = s.status === "falling";
  useAnimationFrame((dt) => {
    const st = sim.current;
    if (st.status !== "falling") return;
    acc.current += dt * SLOW;
    let { x, v } = st;
    let status: Status = st.status;
    while (acc.current >= SIM_DT) {
      acc.current -= SIM_DT;
      const n = lipm(x, v, st.p, SIM_DT, OMEGA);
      x = n.x;
      v = n.v;
      if (Math.abs(x - st.p) > REACH) {
        status = "fell";
        x = st.p + Math.sign(x - st.p) * REACH;
        v = 0;
        break;
      }
      if (Math.abs(v) < 0.003 && Math.abs(x - st.p) < 0.003) {
        status = "caught";
        x = st.p;
        v = 0;
        break;
      }
    }
    // the camera follows, keeping the robot between 30% and 62% of the width
    const sx = (x - st.cam) * PX;
    let cam = st.cam;
    if (sx > W * 0.62) cam = x - (W * 0.62) / PX;
    if (sx < W * 0.3) cam = x - (W * 0.3) / PX;
    commit({ ...st, x, v, status, cam });
  }, running && inView);

  const doPush = () => {
    const st = sim.current;
    if (st.status === "fell") return;
    acc.current = 0;
    commit({ ...st, v: st.v + push, status: "falling" });
  };

  const lean = s.x - s.p;
  const fallen = s.status === "fell";
  // draw the leg; when fallen, tip the body down to the ground
  const comY = fallen ? 0.18 : HEIGHT;
  const com = { x: SX(s.x), y: GROUND - comY * PX };
  const foot = { x: SX(s.p), y: GROUND };
  const ticks: number[] = [];
  for (let k = Math.ceil(s.cam * 2) / 2; k <= s.cam + W / PX; k += 0.5) ticks.push(k);

  const statusText =
    s.status === "standing"
      ? "standing still"
      : s.status === "caught"
        ? "caught: at rest over the new foot"
        : s.status === "fell"
          ? "fell over"
          : xi - s.p > 0.003
            ? "falling forwards"
            : xi - s.p < -0.003
              ? "falling backwards"
              : "settling over the foot";
  const statusColor = s.status === "fell" ? C.b : s.status === "caught" ? C.good : s.status === "falling" ? C.gradInk : C.ink;

  return (
    <VizFrame
      title="Step to the capture point"
      hint="Push, then drag the orange foot or press Step"
      readouts={
        <>
          <Readout label="speed" value={`${s.v >= 0 ? " " : "−"}${Math.abs(s.v).toFixed(2)} m/s`} color={C.gradInk} />
          <Readout label="capture point ahead of the body" value={`${(xi - s.x).toFixed(2)} m`} color={C.a} />
          <Readout label="robot" value={statusText} color={statusColor} big />
        </>
      }
      controls={
        <>
          <Slider label="Push strength" value={push} min={0.2} max={1.0} step={0.1} onChange={setPush} format={(v) => `+${v.toFixed(1)} m/s`} color={C.grad} />
          <div className="flex flex-wrap items-end gap-2">
            <VizButton variant="primary" disabled={fallen} onClick={doPush}>
              Push
            </VizButton>
            <VizButton disabled={fallen || s.status === "standing" || s.status === "caught"} onClick={() => stepTo(null)}>
              Step to capture point
            </VizButton>
            <VizButton
              onClick={() => {
                commit(initial());
                setPlan(null);
                acc.current = 0;
              }}
            >
              Reset
            </VizButton>
          </div>
        </>
      }
      caption="Centre of mass 0.8 m above the ground, shown at 0.3× speed. Drag the orange foot along the ground and let go to step there. A foot can land up to 0.6 m either side of the body (the shaded band)."
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A walking robot modelled as an inverted pendulum, with its capture point marked on the ground">
          <g ref={fsRef} />
          <HatchDefs id={ids.hatch} />
          <rect x={0} y={GROUND} width={W} height={H - GROUND} fill={C.surface2} />
          <rect x={0} y={GROUND} width={W} height={H - GROUND} fill={`url(#${ids.hatch})`} />
          <line x1={0} x2={W} y1={GROUND} y2={GROUND} stroke={C.ink2} strokeWidth={1.6} />
          {ticks.map((k) => (
            <g key={k}>
              <line x1={rnd(SX(k))} x2={rnd(SX(k))} y1={GROUND} y2={GROUND + 6} stroke={C.ink3} />
              <text x={rnd(SX(k))} y={GROUND + 20} textAnchor="middle" fontSize={fs * 0.92} fontFamily="var(--font-geist-mono), monospace" fill={C.ink3}>
                {`${k.toFixed(1)} m`}
              </text>
            </g>
          ))}
          {/* where a foot can land */}
          {!fallen && (
            <rect x={rnd(SX(s.x - REACH))} y={GROUND - 6} width={rnd(2 * REACH * PX)} height={6} fill={mix(C.signal, 0.14)} />
          )}
          {/* constant height */}
          <line x1={0} x2={W} y1={rnd(GROUND - HEIGHT * PX)} y2={rnd(GROUND - HEIGHT * PX)} stroke={C.line} strokeDasharray="5 5" />

          {/* the old foot, lifting away */}
          {s.prevFoot !== null && Math.abs(s.prevFoot - s.p) > 0.01 && (
            <path d={`M${rnd(SX(s.prevFoot)) - 10} ${GROUND} L${rnd(SX(s.prevFoot)) + 10} ${GROUND} L${rnd(SX(s.prevFoot))} ${GROUND - 8} Z`} fill={C.ink3} opacity={0.4} />
          )}

          {/* capture point */}
          {!fallen && (
            <g>
              <line x1={rnd(SX(xi))} x2={rnd(SX(xi))} y1={GROUND - 50} y2={GROUND} stroke={C.a} strokeWidth={2} />
              <circle cx={rnd(SX(xi))} cy={GROUND} r={7} fill={C.surface} stroke={C.a} strokeWidth={2.4} />
              <circle cx={rnd(SX(xi))} cy={GROUND} r={2.4} fill={C.a} />
              <Label x={SX(xi) + (s.v >= 0 ? 6 : -6)} y={GROUND - 42} anchor={s.v >= 0 ? "start" : "end"} color={C.a} size={fs} weight={600}>
                capture point
              </Label>
            </g>
          )}

          {/* the robot */}
          <line x1={rnd(foot.x)} y1={foot.y} x2={rnd(com.x)} y2={rnd(com.y)} stroke={fallen ? C.b : C.ink} strokeWidth={5} strokeLinecap="round" />
          <path d={`M${rnd(foot.x) - 12} ${GROUND} L${rnd(foot.x) + 12} ${GROUND} L${rnd(foot.x)} ${GROUND - 9} Z`} fill={C.ink} />
          <circle cx={rnd(com.x)} cy={rnd(com.y)} r={17} fill={C.surface} stroke={fallen ? C.b : C.ink} strokeWidth={2.4} />
          <ComMark x={com.x} y={com.y} r={8} color={fallen ? C.b : C.ink} />
          {Math.abs(s.v) > 0.02 && !fallen && (
            <Arrow from={{ x: com.x, y: com.y - 30 }} to={{ x: com.x + clamp(s.v * 110, -120, 120), y: com.y - 30 }} color={C.grad} width={3} head={10} />
          )}
          {Math.abs(lean) > 0.01 && !fallen && (
            <Label x={(com.x + foot.x) / 2 + (lean > 0 ? -14 : 14)} y={GROUND - HEIGHT * PX * 0.45} anchor={lean > 0 ? "end" : "start"} color={C.ink3} size={fs}>
              leg
            </Label>
          )}

          {/* the next foot: drag it and let go to step */}
          {!fallen && (
            <g {...drag.handlers}>
              {(() => {
                const fx = plan ?? clamp(s.x + 0.35, s.x - REACH, s.x + REACH);
                const px = rnd(SX(fx));
                return (
                  <g>
                    <rect x={px - 22} y={GROUND - 30} width={44} height={44} fill="transparent" />
                    <path d={`M${px - 12} ${GROUND} L${px + 12} ${GROUND} L${px} ${GROUND - 9} Z`} fill="none" stroke={C.signal} strokeWidth={2.2} strokeDasharray={plan === null ? "3 3" : undefined} />
                    <Label x={px} y={GROUND - 14} color={C.signal} size={fs} weight={600}>
                      {plan === null ? "next foot" : "let go to step"}
                    </Label>
                  </g>
                );
              })()}
            </g>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
