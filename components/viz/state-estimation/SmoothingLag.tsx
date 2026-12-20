"use client";

import { useMemo, useRef, useState } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Legend,
  Obstacle,
  Readout,
  RobotGlyph,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  clamp,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useReadableFontSize,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { SMOOTH, expFilter, movingAverage, smoothScenario } from "./estimation";

/**
 * A robot waits 4 s in front of a wall, then backs away at 0.3 m/s. A noisy range sensor
 * (σ = 10 cm) reads 10 times a second. Smooth the readings with a moving average or an
 * exponential filter: the smoother the estimate, the further it trails behind once moving.
 */

const W = 560;
const H = 392;
const DATA = smoothScenario();
const { dt, T, tMove, v, sigma } = SMOOTH;

// The scene: same pixels per metre both ways.
const SX = scaleLinear([-0.35, 3.85], [16, 544]);
const SY = 46;
// The plot.
const PX = scaleLinear([0, T], [72, 544]);
const PY = scaleLinear([0.6, 3.8], [340, 126]);

type Kind = "ma" | "exp";

/** Steady-state noise left (σ of the estimate while still) and lag (once moving). */
function theory(kind: Kind, n: number, alpha: number) {
  if (kind === "ma") return { noise: sigma / Math.sqrt(n), lag: (v * dt * (n - 1)) / 2 };
  return { noise: sigma * Math.sqrt(alpha / (2 - alpha)), lag: (v * dt * (1 - alpha)) / alpha };
}

export function SmoothingLag({
  filters = "both",
  initialWindow = 5,
  initialAlpha = 0.3,
  hideLag = false,
}: {
  filters?: "ma" | "exp" | "both";
  initialWindow?: number;
  initialAlpha?: number;
  /** Keep the lag hidden until the learner plays, drags or changes the filter (for a Predict above). */
  hideLag?: boolean;
}) {
  const [kind, setKind] = useState<Kind>(filters === "ma" ? "ma" : "exp");
  const [win, setWin] = useState(Number(initialWindow));
  const [alpha, setAlpha] = useState(Number(initialAlpha));
  const [touched, setTouched] = useState(!hideLag);
  const [tc, setTc] = useState(hideLag ? 0 : 10);
  const [playing, setPlaying] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11);
  const k = fs / 11;

  const est = useMemo(() => (kind === "ma" ? movingAverage(DATA.z, win) : expFilter(DATA.z, alpha)), [kind, win, alpha]);
  const th = theory(kind, win, alpha);

  const drag = useSvgDrag(svg, (p) => {
    setTouched(true);
    setPlaying(false);
    setTc(clamp(PX.invert(p.x), 0, T));
  });

  useAnimationFrame(
    (d) =>
      setTc((t) => {
        // the first frame's dt can be a hair below zero; never step time backwards
        const next = t + Math.max(0, d);
        if (next >= T) {
          setPlaying(false);
          return T;
        }
        return next;
      }),
    playing && inView,
  );

  const i = clamp(Math.floor(tc / dt + 1e-6), 0, DATA.t.length - 1);
  const truthNow = DATA.truth[i];
  const estNow = est[i];
  const zNow = DATA.z[i];
  const gap = truthNow - estNow;

  const line = (ys: number[]) => ys.map((y, k) => `${k ? "L" : "M"}${PX(DATA.t[k]).toFixed(1)} ${PY(y).toFixed(1)}`).join(" ");

  return (
    <VizFrame
      title="Smooth the readings"
      hint="Change the filter, drag through time"
      readouts={
        <>
          <Readout label="noise left" value={`${(th.noise * 100).toFixed(1)} cm`} color={th.noise < 0.035 ? C.good : C.ink} />
          <Readout
            label="lag once moving"
            value={touched ? `${(th.lag * 100).toFixed(1)} cm` : "press Play"}
            color={!touched ? C.ink3 : th.lag > 0.1 ? C.b : C.ink}
            big
          />
        </>
      }
      controls={
        <>
          {filters === "both" && (
            <Segmented
              label="Filter"
              options={[
                { value: "ma" as Kind, label: "Moving average" },
                { value: "exp" as Kind, label: "Exponential" },
              ]}
              value={kind}
              onChange={(k) => {
                setTouched(true);
                setKind(k);
              }}
            />
          )}
          {kind === "ma" ? (
            <Slider
              label="Window: average the last"
              value={win}
              min={1}
              max={25}
              step={1}
              onChange={(n) => {
                setTouched(true);
                setWin(n);
              }}
              format={(n) => `${n} reading${n === 1 ? "" : "s"}`}
            />
          ) : (
            <Slider label="α (how far to move towards each reading)" value={alpha} min={0.05} max={1} step={0.05} onChange={(a) => {
                setTouched(true);
                setAlpha(a);
              }}
              format={(a) => a.toFixed(2)} />
          )}
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              onClick={() => {
                if (tc >= T - 1e-6) setTc(0);
                setTouched(true);
                setPlaying((p) => !p);
              }}
            >
              {playing ? "Pause" : "Play"}
            </VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.ink, label: "where the robot really is", shape: "line" },
            { color: C.a, label: `readings (σ = ${sigma * 100} cm)` },
            { color: C.signal, label: "filtered estimate", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Noisy range readings of a robot that waits, then backs away, with a filtered estimate">
          <g ref={fsRef} />
          <HatchDefs id={ids.hatch} />
          {/* the scene: wall on the left, robot backing away from it */}
          <Obstacle x={SX(-0.35)} y={SY - 32} width={SX(0) - SX(-0.35)} height={52} hatchId={ids.hatch} />
          <line x1={SX(0)} x2={SX(3.85)} y1={SY + 20} y2={SY + 20} stroke={C.lineStrong} />
          {[0, 1, 2, 3].map((m) => (
            <g key={m}>
              <line x1={SX(m)} x2={SX(m)} y1={SY + 20} y2={SY + 25} stroke={C.lineStrong} />
              <text x={SX(m)} y={SY + 24 + fs} textAnchor="middle" fontSize={fs} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
                {m} m
              </text>
            </g>
          ))}
          <line x1={SX(0)} x2={SX(zNow)} y1={SY} y2={SY} stroke={C.a} strokeWidth={1.4} strokeDasharray="2 3" />
          <circle cx={SX(zNow)} cy={SY} r={3.4} fill={C.a} stroke={C.surface} strokeWidth={1} />
          {touched && Math.abs(gap) > 0.06 && (
            <g>
              <line x1={SX(estNow)} x2={SX(truthNow)} y1={SY - 24} y2={SY - 24} stroke={C.b} strokeWidth={2} />
              <line x1={SX(estNow)} x2={SX(estNow)} y1={SY - 28} y2={SY - 20} stroke={C.b} strokeWidth={2} />
              <line x1={SX(truthNow)} x2={SX(truthNow)} y1={SY - 28} y2={SY - 20} stroke={C.b} strokeWidth={2} />
              <Label x={(SX(estNow) + SX(truthNow)) / 2} y={SY - 32} color={C.b} size={12 * k} weight={600}>
                {`${Math.abs(gap * 100).toFixed(0)} cm ${gap > 0 ? "behind" : "ahead"}`}
              </Label>
            </g>
          )}
          <RobotGlyph x={SX(truthNow)} y={SY} theta={Math.PI} r={12} />
          <RobotGlyph x={SX(estNow)} y={SY} theta={Math.PI} r={12} variant="estimate" />

          {/* the plot */}
          <rect x={PX(0)} y={PY(3.8)} width={PX(tMove) - PX(0)} height={PY(0.6) - PY(3.8)} fill={C.surface2} opacity={0.6} />
          <Axes x={PX} y={PY} xTicks={[0, 2, 4, 6, 8, 10, 12]} yTicks={[1, 2, 3]} xLabel="Time (s)" yLabel="Distance to wall (m)" />
          <Label x={PX(tMove / 2)} y={PY(3.8) + 12 + 12 * k} color={C.ink3} size={12 * k}>
            waiting
          </Label>
          <Label x={PX((tMove + T) / 2)} y={PY(3.8) + 12 + 12 * k} color={C.ink3} size={12 * k}>
            {`backing away at ${v} m/s`}
          </Label>
          <path d={line(DATA.truth)} fill="none" stroke={C.ink} strokeWidth={2} />
          {DATA.z.map((z, k) => (
            <circle key={k} cx={PX(DATA.t[k])} cy={PY(z)} r={2.4} fill={C.a} stroke={C.surface} strokeWidth={0.8} />
          ))}
          <path d={line(est)} fill="none" stroke={C.signal} strokeWidth={2.4} />
          {/* time cursor: drag anywhere on the plot */}
          <line x1={PX(tc)} x2={PX(tc)} y1={PY(3.8)} y2={PY(0.6)} stroke={C.ink3} strokeDasharray="3 3" />
          <circle cx={PX(tc)} cy={PY(estNow)} r={5} fill={C.signal} stroke={C.surface} strokeWidth={1.5} />
          <rect x={PX(0)} y={PY(3.8)} width={PX(T) - PX(0)} height={PY(0.6) - PY(3.8)} fill="transparent" {...drag.handlers} />
          <circle cx={PX(tc)} cy={PY(3.8)} r={6} fill={C.surface} stroke={C.ink2} strokeWidth={1.6} pointerEvents="none" />
          <Label x={clamp(PX(tc), 110, 500)} y={PY(3.8) - 13} color={C.ink2} size={12 * k} mono>
            {`t = ${tc.toFixed(1)} s`}
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}
