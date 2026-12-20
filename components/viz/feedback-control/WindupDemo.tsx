"use client";

import { useMemo, useState } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Legend,
  Readout,
  Segmented,
  Slider,
  VizFrame,
  scaleLinear,
  useSvgIds,
  useReadableFontSize,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { simulatePid, tracePath } from "./cart";
import { ClipRect, PlotTitle } from "./parts";

/**
 * Integral windup. The cart's wheel is jammed for the first few seconds while the PID keeps
 * running. The motor is already at its limit, but the integral keeps growing. When the wheel
 * comes free, all that stored-up push sends the cart far past the target.
 */

const W = 560;
const H = 482;
const T = 8;
const TARGET = 1;
const GAINS = { kp: 40, ki: 20, kd: 10 };
const LIMIT = 3;
const X = scaleLinear([0, T], [66, 540]);
const TOP = { y0: 196, y1: 26 };
const BOT = { y0: 424, y1: 262 };
const Y = scaleLinear([0, 2.6], [TOP.y0, TOP.y1]);
const U = scaleLinear([-30, 75], [BOT.y0, BOT.y1]);

export function WindupDemo({ initialStuck = 2 }: { initialStuck?: number }) {
  const [stuck, setStuck] = useState(Number(initialStuck));
  const [aw, setAw] = useState<"off" | "clamp">("off");
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 16);
  const clipTop = `${ids.hatch}-top`;
  const clipBot = `${ids.hatch}-bot`;

  const sim = useMemo(
    () =>
      simulatePid({
        ...GAINS,
        T,
        target: TARGET,
        stuckUntil: stuck,
        iLimit: aw === "clamp" ? LIMIT : undefined,
      }),
    [stuck, aw],
  );
  const peak = Math.max(...sim.x);
  const iPeak = Math.max(...sim.i);

  const jam = (y0: number, y1: number) =>
    stuck > 0 ? (
      <g>
        <rect
          x={X(0)}
          y={Math.min(y0, y1)}
          width={X(stuck) - X(0)}
          height={Math.abs(y0 - y1)}
          fill={C.surface2}
        />
        <rect
          x={X(0)}
          y={Math.min(y0, y1)}
          width={X(stuck) - X(0)}
          height={Math.abs(y0 - y1)}
          fill={`url(#${ids.hatch})`}
        />
      </g>
    ) : null;

  return (
    <VizFrame
      title="Stuck, then free"
      hint="Jam the wheel, then try the clamp"
      readouts={
        <>
          <Readout
            label="overshoot"
            value={`${Math.max(0, (peak - TARGET) * 100).toFixed(0)} cm`}
            color={peak - TARGET > 0.1 ? C.b : C.good}
            big
          />
          <Readout
            label="biggest I term"
            value={`${iPeak.toFixed(1)} N`}
            color={C.violet}
          />
        </>
      }
      controls={
        <>
          <Slider
            label="Wheel jammed for"
            value={stuck}
            min={0}
            max={3}
            step={0.25}
            onChange={setStuck}
            format={(v) => `${v.toFixed(2)} s`}
          />
          <Segmented
            label="Anti-windup"
            options={[
              { value: "off", label: "Off" },
              { value: "clamp", label: "Clamp I term at ±3 N" },
            ]}
            value={aw}
            onChange={setAw}
          />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.ink, label: "cart position", shape: "line" },
            { color: C.signal, label: "motor command", shape: "line" },
            { color: C.violet, label: "I term", shape: "line" },
          ]}
        />
      }
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full select-none"
        role="img"
        aria-label="Integral windup: a jammed cart, its position, the motor command and the integral term"
      >
        <g ref={fsRef} />
        <HatchDefs id={ids.hatch} />
        <ClipRect id={clipTop} x0={66} x1={540} y0={TOP.y0} y1={TOP.y1} />
        <ClipRect id={clipBot} x0={66} x1={540} y0={BOT.y0} y1={BOT.y1} />

        {/* position */}
        {jam(TOP.y0, TOP.y1)}
        <Axes
          x={X}
          y={Y}
          xTicks={[0, 2, 4, 6, 8]}
          yTicks={[0, 0.5, 1, 1.5, 2, 2.5]}
          xLabel=""
          yLabel="Position (m)"
        />
        <PlotTitle x={70} y={TOP.y1 - 9} size={fs}>
          cart position
        </PlotTitle>
        {stuck >= 0.75 && (
          <Label
            x={X(stuck / 2)}
            y={TOP.y0 - 30}
            color={C.ink2}
            size={fs}
            weight={600}
          >
            jammed
          </Label>
        )}
        <g clipPath={`url(#${clipTop})`}>
          <line
            x1={66}
            x2={540}
            y1={Y(TARGET)}
            y2={Y(TARGET)}
            stroke={C.a}
            strokeWidth={1.6}
            strokeDasharray="5 4"
          />
          <path
            d={tracePath(sim.t, sim.x, X, Y, 2)}
            fill="none"
            stroke={C.ink}
            strokeWidth={2.2}
          />
        </g>
        <Label
          x={536}
          y={Y(TARGET) + 16}
          anchor="end"
          color={C.a}
          size={fs - 1}
          weight={600}
        >
          target
        </Label>

        {/* command and integral */}
        {jam(BOT.y0, BOT.y1)}
        <Axes
          x={X}
          y={U}
          xTicks={[0, 2, 4, 6, 8]}
          yTicks={[-20, 0, 20, 40, 60]}
          xLabel="Time (s)"
          yLabel="Push (N)"
        />
        <PlotTitle x={70} y={BOT.y1 - 9} size={fs}>
          command and I term
        </PlotTitle>
        <g clipPath={`url(#${clipBot})`}>
          {[-20, 20].map((v) => (
            <line
              key={v}
              x1={66}
              x2={540}
              y1={U(v)}
              y2={U(v)}
              stroke={C.ink3}
              strokeWidth={1}
              strokeDasharray="2 4"
            />
          ))}
          <path
            d={tracePath(sim.t, sim.i, X, U, 2)}
            fill="none"
            stroke={C.violet}
            strokeWidth={2}
          />
          <path
            d={tracePath(sim.t, sim.u, X, U, 2)}
            fill="none"
            stroke={C.signal}
            strokeWidth={2.4}
          />
        </g>
        <Label x={536} y={U(20) - 5} anchor="end" color={C.ink3} size={fs - 1}>
          motor limit
        </Label>
      </svg>
    </VizFrame>
  );
}
