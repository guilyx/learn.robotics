"use client";

import { useRef, useState } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Readout,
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
  useReadableFontSize,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { lipm, omegaOf, rnd } from "./legged";
import { ComMark, pathD } from "./parts";

/**
 * The linear inverted pendulum: all the robot's mass at one point, kept at a constant height
 * above a single foot. Lean it a little, let go, and it falls away from the foot faster and
 * faster. The plot shows how far it has leaned over time.
 */

const W = 560;
const SCENE_H = 236;
const PX = 120; // pixels per metre in the scene, the same on x and y
const GROUND = SCENE_H - 22;
const SX = (x: number) => 200 + x * PX;
const SY = (y: number) => GROUND - y * PX;
const PLOT = { top: SCENE_H + 24, bottom: SCENE_H + 190 };
const H = PLOT.bottom + 46;
const T_MAX = 2;
const X_LIM = 0.8; // m: lying on the ground, more or less
const TX = scaleLinear([0, T_MAX], [64, W - 20]);
const TY = scaleLinear([-0.8, 0.8], [PLOT.bottom, PLOT.top]);

/** Time to lean from x0 to `to` (same side), starting at rest. */
export const timeToLean = (x0: number, to: number, w: number) => Math.acosh(to / Math.abs(x0)) / w;

export function LipmFall({ height = 0.8, lean = 0.02 }: { height?: number; lean?: number }) {
  const [h, setH] = useState(Number(height));
  const [x0, setX0] = useState(Number(lean));
  const [t, setT] = useState(0);
  const [running, setRunning] = useState(false);
  const [ran, setRan] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 18);
  const w = omegaOf(h);
  const tFall = Math.abs(x0) > 1e-4 ? Math.min(T_MAX, timeToLean(x0, X_LIM, w)) : T_MAX;

  const drag = useSvgDrag(svg, (p) => {
    if (running) return;
    const x = clamp((p.x - 200) / PX, -0.25, 0.25);
    setX0(Math.round(x * 100) / 100);
    setT(0);
    setRan(false);
  });

  useAnimationFrame((dt) => {
    setT((v) => {
      const n = v + dt;
      if (n >= tFall) {
        setRunning(false);
        setRan(true);
        return tFall;
      }
      return n;
    });
  }, running && inView);

  const go = () => {
    if (reduced) {
      setT(tFall);
      setRan(true);
      return;
    }
    setT(0);
    setRunning(true);
  };

  const x = clamp(lipm(x0, 0, 0, t, w).x, -X_LIM, X_LIM);
  const curve: { x: number; y: number }[] = [];
  const shownT = running || ran ? t : 0;
  for (let i = 0; i <= 200; i++) {
    const tt = (i / 200) * T_MAX;
    if (tt > shownT + 1e-9) break;
    const xx = lipm(x0, 0, 0, tt, w).x;
    curve.push({ x: TX(tt), y: TY(clamp(xx, -X_LIM, X_LIM)) });
    if (Math.abs(xx) >= X_LIM) break;
  }
  const t50 = Math.abs(x0) > 1e-4 ? timeToLean(x0, 0.5, w) : null;

  const com = { x: SX(x), y: SY(h) };
  const foot = { x: SX(0), y: SY(0) };

  return (
    <VizFrame
      title="Let go and it falls"
      hint="Drag the body to lean it, then let go"
      readouts={
        <>
          <Readout label="lean" value={`${(x0 * 100).toFixed(0)} cm`} />
          <Readout label="ω₀ = √(g/h)" value={`${w.toFixed(2)} per second`} />
          <Readout
            label="time to lean 50 cm"
            value={!ran ? "let go to find out" : t50 === null ? "never: it's balanced" : `${t50.toFixed(2)} s`}
            color={ran ? C.ink : C.ink3}
            big
          />
        </>
      }
      controls={
        <>
          <Slider label="Height of the centre of mass h" value={h} min={0.4} max={1.6} step={0.1} onChange={(v) => { setH(v); setT(0); setRan(false); setRunning(false); }} format={(v) => `${v.toFixed(1)} m`} />
          <div className="flex items-end gap-2">
            <VizButton variant="primary" disabled={running} onClick={go}>
              Let go
            </VizButton>
            <VizButton onClick={() => { setT(0); setRunning(false); setRan(false); }}>Reset</VizButton>
          </div>
        </>
      }
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="An inverted pendulum falling away from its foot, and a plot of its lean over time">
          <g ref={fsRef} />
          <HatchDefs id={ids.hatch} />
          <rect x={0} y={GROUND} width={W} height={18} fill={C.surface2} />
          <rect x={0} y={GROUND} width={W} height={18} fill={`url(#${ids.hatch})`} />
          <line x1={0} x2={W} y1={GROUND} y2={GROUND} stroke={C.ink2} strokeWidth={1.6} />
          {/* constant height */}
          <line x1={20} x2={W - 20} y1={rnd(SY(h))} y2={rnd(SY(h))} stroke={C.lineStrong} strokeDasharray="5 5" />
          <Label x={W - 20} y={rnd(SY(h)) - 8} anchor="end" color={C.ink3} size={fs}>
            {`the centre of mass stays ${h.toFixed(1)} m up`}
          </Label>
          {/* the lean, dimensioned */}
          {Math.abs(x) > 0.005 && (
            <g>
              <line x1={foot.x} x2={rnd(com.x)} y1={GROUND + 10} y2={GROUND + 10} stroke={C.ink3} strokeWidth={1.2} />
              <line x1={foot.x} x2={foot.x} y1={GROUND + 5} y2={GROUND + 15} stroke={C.ink3} strokeWidth={1.2} />
            </g>
          )}
          {/* leg: a massless telescope from the foot to the centre of mass */}
          <line x1={foot.x} y1={foot.y} x2={rnd(com.x)} y2={rnd(com.y)} stroke={C.ink} strokeWidth={5} strokeLinecap="round" />
          <path d={`M${foot.x - 12} ${GROUND} L${foot.x + 12} ${GROUND} L${foot.x} ${GROUND - 9} Z`} fill={C.ink} />
          <g {...drag.handlers}>
            <circle cx={rnd(com.x)} cy={rnd(com.y)} r={24} fill="transparent" />
            <circle cx={rnd(com.x)} cy={rnd(com.y)} r={16} fill={C.surface} stroke={C.ink} strokeWidth={2.4} />
            <ComMark x={com.x} y={com.y} r={8} />
          </g>
          <Label x={foot.x} y={GROUND - 16} anchor="end" color={C.ink3} size={fs}>
            foot
          </Label>

          {/* lean over time */}
          <Axes x={TX} y={TY} xTicks={[0, 0.5, 1, 1.5, 2]} yTicks={[-0.8, -0.4, 0, 0.4, 0.8]} xLabel="Time after letting go (s)" yLabel="Lean (m)" />
          {curve.length > 1 && <path d={pathD(curve)} fill="none" stroke={C.signal} strokeWidth={2.6} />}
          {(running || ran) && curve.length > 0 && <circle cx={curve[curve.length - 1].x} cy={curve[curve.length - 1].y} r={5} fill={C.signal} stroke={C.surface} strokeWidth={1.5} />}
          {ran && t50 !== null && t50 <= T_MAX && (
            <g>
              <line x1={rnd(TX(t50))} x2={rnd(TX(t50))} y1={rnd(TY(Math.sign(x0) * 0.5))} y2={PLOT.bottom} stroke={C.ink3} strokeDasharray="3 3" />
              <circle cx={rnd(TX(t50))} cy={rnd(TY(Math.sign(x0) * 0.5))} r={4} fill={C.ink} />
            </g>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
