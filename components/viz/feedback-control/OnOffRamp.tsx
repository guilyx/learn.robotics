"use client";

import { useMemo, useState } from "react";
import {
  Axes,
  HatchDefs,
  Legend,
  Readout,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useSvgIds,
  useReadableFontSize,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { CART, simulateOnOff, tracePath } from "./cart";
import {
  Cart,
  ClipRect,
  PushArrow,
  Ramp,
  TargetMark,
  sampleAt,
  usePlayback,
  type RampGeometry,
} from "./parts";

/**
 * On-off control of the cart on its ramp. Below the target the motor pushes uphill with 4 N;
 * above it, the motor switches off and the ramp pulls the cart back. With a slow motor it
 * swings; with a noisy sensor it chatters. A dead band (hysteresis) trades swing for clicks.
 */

const W = 560;
const H = 398;
const T = 10;
const TARGET = 1;
const G: RampGeometry = {
  ox: 34,
  oy: 146,
  s0: 0.6,
  s1: 1.36,
  k: 660,
  deg: CART.rampDeg,
};
const PT = { x0: 66, x1: 540, y0: 340, y1: 222 };
const X = scaleLinear([0, T], [PT.x0, PT.x1]);
const Y = scaleLinear([0.75, 1.25], [PT.y0, PT.y1]);
const STRIP = { y: 192, h: 12 };

const LAGS = [
  { value: 0, label: "Instant" },
  { value: 0.1, label: "0.1 s" },
  { value: 0.3, label: "0.3 s" },
];

export function OnOffRamp({
  showLag = true,
  showNoise = false,
  showBand = false,
  initialLag = 0.1,
  initialNoise = 0,
  initialBand = 0,
}: {
  showLag?: boolean;
  showNoise?: boolean;
  showBand?: boolean;
  initialLag?: number;
  initialNoise?: number;
  initialBand?: number;
}) {
  const [lag, setLag] = useState(Number(initialLag));
  const [noise, setNoise] = useState(Number(initialNoise));
  const [band, setBand] = useState(Number(initialBand));
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 16);
  const clip = `${ids.hatch}-clip`;

  const sim = useMemo(
    () => simulateOnOff({ lag, noise, band, target: TARGET, T }),
    [lag, noise, band],
  );
  const play = usePlayback(T, `${lag}|${noise}|${band}`);
  const k = sampleAt(play.t, CART.dt, sim.x.length);
  const x = sim.x[k];
  const on = sim.on[k];
  const switches = sim.switchTimes.filter((s) => s <= play.t + 1e-9).length;

  // swing in the second half of the run, once it's settled into its rhythm
  const late = sim.x.slice(sim.x.length / 2);
  const swing = (Math.max(...late) - Math.min(...late)) / 2;

  // on-intervals for the motor strip
  const intervals = useMemo(() => {
    const out: [number, number][] = [];
    let start: number | null = null;
    sim.on.forEach((o, i) => {
      const t = sim.t[i] - CART.dt;
      if (o && start === null) start = t;
      if (!o && start !== null) {
        out.push([start, t]);
        start = null;
      }
    });
    if (start !== null) out.push([start, T]);
    return out;
  }, [sim]);

  const every = 2;
  const path = tracePath(sim.t, sim.x, X, Y, every, k + 1);
  const measPath = noise > 0 ? tracePath(sim.t, sim.meas, X, Y, 1, k + 1) : "";

  return (
    <VizFrame
      title="On below the line, off above it"
      hint="Change the motor, then watch"
      readouts={
        <>
          <Readout
            label="time"
            value={`${play.t.toFixed(1)} s`}
            color={C.ink2}
          />
          <Readout
            label="motor switched"
            value={`${switches} times`}
            color={switches > 40 ? C.b : C.signal}
            big
          />
          <Readout
            label="swing"
            value={play.done ? `±${(swing * 100).toFixed(1)} cm` : "…"}
            color={C.ink}
          />
        </>
      }
      controls={
        <>
          {showLag && (
            <Segmented
              label="How quickly the motor responds"
              options={LAGS}
              value={lag}
              onChange={setLag}
            />
          )}
          {showNoise && (
            <Segmented
              label="Sensor noise"
              options={[
                { value: 0, label: "None" },
                { value: 0.01, label: "About 1 cm" },
              ]}
              value={noise}
              onChange={setNoise}
            />
          )}
          {showBand && (
            <Slider
              label="Dead band (each side of the target)"
              value={band}
              min={0}
              max={0.1}
              step={0.005}
              onChange={setBand}
              format={(v) => `${(v * 100).toFixed(1)} cm`}
            />
          )}
          <div className="flex items-end gap-2">
            <VizButton onClick={play.toggle}>
              {play.playing ? "Pause" : play.done ? "Replay" : "Play"}
            </VizButton>
            <VizButton onClick={play.restart}>Restart</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.ink, label: "cart position", shape: "line" },
            { color: C.a, label: "target", shape: "line" },
            ...(noise > 0
              ? [
                  {
                    color: mix(C.a, 0.5),
                    label: "what the sensor reads",
                    shape: "line" as const,
                  },
                ]
              : []),
            { color: C.signal, label: "motor on" },
            ...(band > 0 ? [{ color: mix(C.a, 0.3), label: "dead band" }] : []),
          ]}
        />
      }
    >
      <div ref={play.ref}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full select-none"
          role="img"
          aria-label="A cart on a ramp held at a target by an on-off motor, with its position plotted over time"
        >
          <g ref={fsRef} />
          <HatchDefs id={ids.hatch} />
          <ClipRect id={clip} x0={PT.x0} x1={PT.x1} y0={PT.y0} y1={PT.y1} />

          {/* the scene */}
          <Ramp g={G} hatchId={ids.hatch} />
          <TargetMark g={G} s={TARGET} band={band} size={fs} />
          <Cart g={G} s={x} />
          {on && (
            <PushArrow
              g={G}
              s={x}
              force={4}
              pxPerN={9}
              label="motor on"
              size={fs}
            />
          )}

          {/* the motor strip */}
          <text
            x={PT.x0 - 8}
            y={STRIP.y + STRIP.h - 2}
            textAnchor="end"
            fontSize={fs - 1}
            fill={C.ink3}
          >
            motor
          </text>
          <rect
            x={PT.x0}
            y={STRIP.y}
            width={PT.x1 - PT.x0}
            height={STRIP.h}
            fill={C.surface2}
          />
          {intervals
            .filter(([a]) => a <= play.t)
            .map(([a, b], i) => (
              <rect
                key={i}
                x={X(a)}
                y={STRIP.y}
                width={Math.max(0.8, X(Math.min(b, play.t)) - X(a))}
                height={STRIP.h}
                fill={C.signal}
                shapeRendering="crispEdges"
              />
            ))}

          {/* the plot */}
          <Axes
            x={X}
            y={Y}
            xTicks={[0, 2, 4, 6, 8, 10]}
            yTicks={[0.8, 1, 1.2]}
            xLabel="Time (s)"
            yLabel="Position (m)"
            yFormat={(v) => v.toFixed(1)}
          />
          <g clipPath={`url(#${clip})`}>
            {band > 0 && (
              <rect
                x={PT.x0}
                y={Y(TARGET + band)}
                width={PT.x1 - PT.x0}
                height={Y(TARGET - band) - Y(TARGET + band)}
                fill={mix(C.a, 0.12)}
              />
            )}
            <line
              x1={PT.x0}
              x2={PT.x1}
              y1={Y(TARGET)}
              y2={Y(TARGET)}
              stroke={C.a}
              strokeWidth={1.6}
              strokeDasharray="5 4"
            />
            {measPath && (
              <path
                d={measPath}
                fill="none"
                stroke={C.a}
                strokeOpacity={0.45}
                strokeWidth={1}
              />
            )}
            <path d={path} fill="none" stroke={C.ink} strokeWidth={2} />
            <circle
              cx={X(sim.t[k])}
              cy={Y(x)}
              r={4}
              fill={C.ink}
              stroke={C.surface}
              strokeWidth={1.5}
            />
          </g>
        </svg>
      </div>
    </VizFrame>
  );
}
