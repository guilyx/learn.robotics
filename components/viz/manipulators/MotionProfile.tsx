"use client";

import { useMemo, useRef, useState } from "react";
import {
  Axes,
  Label,
  Legend,
  Readout,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  ticks,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { DEG, profileAt, rnd, trapezoid, type Shape } from "./arm";

/**
 * One joint turning from 0 to a target angle. Plots its angle, speed and acceleration over time.
 * Default: a trapezoidal profile with sliders for the distance and the limits (it turns into a
 * triangle when the move is short). With `compare`: the same 90° move in 2 s, three ways.
 */

const W = 560;
const PL = 214; // plots' left edge
const PR = W - 14;
const PH = 66; // height of one plot
const GAP = 26;
const TOP = 22;
const H = TOP + 3 * PH + 2 * GAP + 42;
const rows = [0, 1, 2].map((i) => TOP + i * (PH + GAP));
const DIAL = { x: 96, y: 150, r: 62 };
const SHAPES: Shape[] = ["trapezoid", "cubic", "quintic"];
const NAMES: Record<Shape, string> = { trapezoid: "Trapezoid", cubic: "Cubic", quintic: "Quintic" };

type Curve = { t: number; p: number; v: number; a: number }[];

function sample(fn: (t: number) => { p: number; v: number; a: number }, T: number, n = 240): Curve {
  const out: Curve = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * T;
    out.push({ t, ...fn(t) });
  }
  return out;
}

/** Path for one quantity of a sampled curve. Samples are dense, so jumps look vertical. */
function curvePath(c: Curve, key: "p" | "v" | "a", X: (v: number) => number, Y: (v: number) => number) {
  return c.map((s, i) => `${i ? "L" : "M"}${rnd(X(s.t))} ${rnd(Y(s[key]))}`).join(" ");
}

export function MotionProfile({ compare = false }: { compare?: boolean }) {
  const cmp = compare === true || String(compare) === "true";
  const [dist, setDist] = useState(90);
  const [vMax, setVMax] = useState(60);
  const [aMax, setAMax] = useState(120);
  const [shape, setShape] = useState<Shape>("quintic");
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [touched, setTouched] = useState(false); // hide the duration until the learner acts (it answers a Predict)
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();

  const D = cmp ? 90 : dist;
  const trap = useMemo(() => trapezoid(dist, vMax, aMax), [dist, vMax, aMax]);
  const T = cmp ? 2 : trap.T;
  const fn = (s: Shape) => (cmp ? (tt: number) => profileAt(s, 90, 2, tt) : (tt: number) => trap.at(tt));
  const curves = useMemo(() => {
    if (!cmp) return { trapezoid: sample(trap.at, trap.T) } as Partial<Record<Shape, Curve>>;
    return Object.fromEntries(SHAPES.map((s) => [s, sample((tt) => profileAt(s, 90, 2, tt), 2)])) as Partial<Record<Shape, Curve>>;
  }, [cmp, trap]);
  const active: Shape = cmp ? shape : "trapezoid";

  // axes
  const tMax = cmp ? 2 : Math.max(1, Math.ceil(T * 1.2 * 2) / 2);
  const X = scaleLinear([0, tMax], [PL, PR]);
  const pMax = cmp ? 90 : Math.max(30, Math.ceil(D / 30) * 30);
  const vTop = cmp ? 90 : Math.max(30, Math.ceil((vMax * 1.05) / 30) * 30);
  const aTop = cmp ? 150 : Math.max(60, Math.ceil((aMax * 1.05) / 60) * 60);
  const YP = scaleLinear([0, pMax], [rows[0] + PH, rows[0]]);
  const YV = scaleLinear([0, vTop], [rows[1] + PH, rows[1]]);
  const YA = scaleLinear([-aTop, aTop], [rows[2] + PH, rows[2]]);
  const xt = ticks(0, tMax, tMax > 4 ? 6 : 4);
  const fmt = (v: number) => (Math.abs(v) >= 1000 ? `${v / 1000}k` : String(v));

  useAnimationFrame(
    (dt) =>
      setT((v) => {
        const n = v + dt;
        if (n >= T + 0.6) {
          setPlaying(false);
          return T;
        }
        return n;
      }),
    playing && inView,
  );

  const now = fn(active)(Math.min(t, T));
  const ang = now.p * DEG;
  const target = D * DEG;
  const tipX = DIAL.x + DIAL.r * Math.cos(ang);
  const tipY = DIAL.y - DIAL.r * Math.sin(ang);
  const arcLarge = target > Math.PI ? 1 : 0;

  const peaks = (s: Shape) => {
    const c = curves[s]!;
    return { v: Math.max(...c.map((q) => q.v)), a: Math.max(...c.map((q) => Math.abs(q.a))) };
  };
  const pk = peaks(active);

  const plotLabel = (y: number, text: string, color: string) => (
    <Label x={PL} y={y - 6} anchor="start" color={color} weight={600} size={12}>
      {text}
    </Label>
  );

  const phaseLabels =
    !cmp && X(T - trap.ta) - X(trap.ta) > 130 ? (
      <g>
        <Label x={X(trap.ta) + 4} y={YV(0) - 6} anchor="start" color={C.ink3} size={11}>
          speed up
        </Label>
        <Label x={(X(trap.ta) + X(T - trap.ta)) / 2} y={YV(trap.vPeak) + 15} color={C.ink3} size={11}>
          cruise
        </Label>
        <Label x={X(T - trap.ta) - 4} y={YV(0) - 6} anchor="end" color={C.ink3} size={11}>
          slow down
        </Label>
      </g>
    ) : null;

  const play = () => {
    setTouched(true);
    if (reduced) {
      setT(T);
      return;
    }
    if (t >= T - 1e-6) setT(0);
    setPlaying((p) => !p);
  };

  return (
    <VizFrame
      title={cmp ? "Three ways to turn 90° in 2 seconds" : "Speed up, cruise, slow down"}
      hint={cmp ? "Pick a shape, then play" : "Change the move and the limits"}
      readouts={
        cmp ? (
          <>
            <Readout label="peak speed" value={`${pk.v.toFixed(0)}°/s`} color={C.gradInk} />
            <Readout label="peak acceleration" value={`${pk.a.toFixed(0)}°/s²`} />
            <Readout
              label="acceleration jumps"
              value={active === "trapezoid" ? "4 times" : active === "cubic" ? "at start and end" : "never"}
              color={active === "quintic" ? C.good : C.b}
            />
          </>
        ) : (
          <>
            <Readout label="the move takes" value={touched ? `${T.toFixed(2)} s` : "press Play"} color={touched ? C.signal : C.ink3} big />
            <Readout label="top speed reached" value={`${trap.vPeak.toFixed(0)}°/s`} color={C.gradInk} />
            <Readout label="shape" value={trap.triangle ? "triangle" : "trapezoid"} />
          </>
        )
      }
      controls={
        cmp ? (
          <>
            <Segmented
              label="Profile"
              options={SHAPES.map((s) => ({ value: s, label: NAMES[s] }))}
              value={shape}
              onChange={(s) => {
                setShape(s);
                setT(0);
                setPlaying(false);
              }}
            />
            <div className="flex items-end gap-2">
              <VizButton variant="primary" onClick={play}>
                {playing ? "Pause" : "Play"}
              </VizButton>
              <VizButton
                onClick={() => {
                  setT(0);
                  setPlaying(false);
                }}
              >
                Reset
              </VizButton>
            </div>
          </>
        ) : (
          <>
            <Slider
              label="Turn the joint by"
              value={dist}
              min={10}
              max={180}
              step={5}
              onChange={(v) => {
                setDist(v);
                setTouched(true);
                setT(0);
                setPlaying(false);
              }}
              format={(v) => `${v}°`}
            />
            <Slider
              label="Top speed"
              value={vMax}
              min={30}
              max={120}
              step={5}
              onChange={(v) => {
                setVMax(v);
                setTouched(true);
                setT(0);
                setPlaying(false);
              }}
              format={(v) => `${v}°/s`}
              color={C.grad}
            />
            <Slider
              label="Top acceleration"
              value={aMax}
              min={60}
              max={360}
              step={10}
              onChange={(v) => {
                setAMax(v);
                setTouched(true);
                setT(0);
                setPlaying(false);
              }}
              format={(v) => `${v}°/s²`}
              color={C.ink2}
            />
            <div className="flex items-end gap-2">
              <VizButton variant="primary" onClick={play}>
                {playing ? "Pause" : "Play"}
              </VizButton>
              <VizButton
                onClick={() => {
                  setT(0);
                  setPlaying(false);
                }}
              >
                Reset
              </VizButton>
            </div>
          </>
        )
      }
      caption={
        cmp ? (
          <Legend
            items={[
              { color: C.signal, label: "angle", shape: "line" },
              { color: C.grad, label: "speed", shape: "line" },
              { color: C.ink2, label: "acceleration", shape: "line" },
              { color: C.ink3, label: "the other two shapes", shape: "line" },
            ]}
          />
        ) : undefined
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A joint turning, with plots of its angle, speed and acceleration over time">
          {/* the joint */}
          <Label x={DIAL.x} y={DIAL.y - DIAL.r - 26} color={C.ink3} size={12}>
            the joint
          </Label>
          <path
            d={`M${rnd(DIAL.x + DIAL.r + 12)} ${DIAL.y} A${DIAL.r + 12} ${DIAL.r + 12} 0 ${arcLarge} 0 ${rnd(DIAL.x + (DIAL.r + 12) * Math.cos(target))} ${rnd(DIAL.y - (DIAL.r + 12) * Math.sin(target))}`}
            fill="none"
            stroke={C.line}
            strokeWidth={6}
            strokeLinecap="round"
          />
          {now.p > 0.5 && (
            <path
              d={`M${rnd(DIAL.x + DIAL.r + 12)} ${DIAL.y} A${DIAL.r + 12} ${DIAL.r + 12} 0 ${ang > Math.PI ? 1 : 0} 0 ${rnd(DIAL.x + (DIAL.r + 12) * Math.cos(ang))} ${rnd(DIAL.y - (DIAL.r + 12) * Math.sin(ang))}`}
              fill="none"
              stroke={C.signal}
              strokeWidth={3}
              strokeLinecap="round"
            />
          )}
          <line x1={DIAL.x} y1={DIAL.y} x2={DIAL.x + DIAL.r} y2={DIAL.y} stroke={C.ink3} strokeWidth={3} strokeDasharray="5 5" strokeLinecap="round" />
          <line
            x1={DIAL.x}
            y1={DIAL.y}
            x2={rnd(DIAL.x + DIAL.r * Math.cos(target))}
            y2={rnd(DIAL.y - DIAL.r * Math.sin(target))}
            stroke={C.a}
            strokeWidth={2}
            strokeDasharray="3 4"
          />
          <circle cx={rnd(DIAL.x + DIAL.r * Math.cos(target))} cy={rnd(DIAL.y - DIAL.r * Math.sin(target))} r={5} fill="none" stroke={C.a} strokeWidth={2} />
          <line x1={DIAL.x} y1={DIAL.y} x2={rnd(tipX)} y2={rnd(tipY)} stroke={C.ink} strokeWidth={9} strokeLinecap="round" />
          <line x1={DIAL.x} y1={DIAL.y} x2={rnd(tipX)} y2={rnd(tipY)} stroke={C.surface2} strokeWidth={4.6} strokeLinecap="round" />
          <circle cx={DIAL.x} cy={DIAL.y} r={8} fill={C.surface} stroke={C.ink} strokeWidth={2.2} />
          <circle cx={DIAL.x} cy={DIAL.y} r={2.4} fill={C.ink} />
          <circle cx={rnd(tipX)} cy={rnd(tipY)} r={6} fill={C.signal} stroke={C.surface} strokeWidth={2} />
          <Label x={DIAL.x} y={DIAL.y + 42} color={C.signal} weight={600} size={13} mono>
            {`${now.p.toFixed(0)}°`}
          </Label>
          <Label x={DIAL.x} y={DIAL.y + 60} color={C.ink3} size={12} mono>
            {`t = ${Math.min(t, T).toFixed(2)} s`}
          </Label>

          {/* plots */}
          <Axes x={X} y={YP} xTicks={xt} yTicks={[0, pMax / 2, pMax]} xFormat={() => ""} yFormat={fmt} />
          <Axes x={X} y={YV} xTicks={xt} yTicks={[0, vTop / 2, vTop]} xFormat={() => ""} yFormat={fmt} />
          <Axes x={X} y={YA} xTicks={xt} yTicks={[-aTop, 0, aTop]} xLabel="time (s)" yFormat={fmt} />
          <line x1={PL} x2={PR} y1={YA(0)} y2={YA(0)} stroke={C.lineStrong} />

          {cmp &&
            SHAPES.filter((s) => s !== active).map((s) => (
              <g key={s} opacity={0.55}>
                <path d={curvePath(curves[s]!, "p", X, YP)} fill="none" stroke={C.ink3} strokeWidth={1.4} />
                <path d={curvePath(curves[s]!, "v", X, YV)} fill="none" stroke={C.ink3} strokeWidth={1.4} />
                <path d={curvePath(curves[s]!, "a", X, YA)} fill="none" stroke={C.ink3} strokeWidth={1.4} />
              </g>
            ))}
          <path d={curvePath(curves[active]!, "p", X, YP)} fill="none" stroke={C.signal} strokeWidth={2.6} />
          <path d={curvePath(curves[active]!, "v", X, YV)} fill="none" stroke={C.grad} strokeWidth={2.6} />
          <path d={curvePath(curves[active]!, "a", X, YA)} fill="none" stroke={C.ink2} strokeWidth={2.2} strokeLinejoin="round" />
          {phaseLabels}
          {plotLabel(rows[0], "angle (°)", C.signal)}
          {plotLabel(rows[1], "speed (°/s)", C.gradInk)}
          {plotLabel(rows[2], "acceleration (°/s²)", C.ink2)}

          {/* playhead */}
          {t > 0 && (
            <g>
              <line x1={rnd(X(Math.min(t, T)))} x2={rnd(X(Math.min(t, T)))} y1={rows[0]} y2={rows[2] + PH} stroke={C.ink3} strokeDasharray="3 4" />
              <circle cx={rnd(X(Math.min(t, T)))} cy={rnd(YP(now.p))} r={4.5} fill={C.signal} stroke={C.surface} strokeWidth={1.5} />
              <circle cx={rnd(X(Math.min(t, T)))} cy={rnd(YV(now.v))} r={4.5} fill={C.grad} stroke={C.surface} strokeWidth={1.5} />
              <circle cx={rnd(X(Math.min(t, T)))} cy={rnd(YA(now.a))} r={4.5} fill={C.ink2} stroke={C.surface} strokeWidth={1.5} />
            </g>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
