"use client";

import { useMemo, useState } from "react";
import {
  Axes,
  Label,
  Legend,
  Readout,
  Segmented,
  VizFrame,
  scaleLinear,
  useSvgIds,
  useReadableFontSize,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { tracePath } from "./cart";
import { ClipRect, PlotTitle } from "./parts";
import { simulateTracking, type TrackMode } from "./tracking";

/**
 * The cart follows a planned move. PID only reacts to the error; feedforward pushes for the
 * planned motion in advance; MPC predicts a second ahead with a model and plans its pushes
 * inside the motor's limits.
 */

const W = 560;
const H = 462;
const T = 4;
const X = scaleLinear([0, T], [66, 540]);
const TOP = { y0: 196, y1: 26 };
const BOT = { y0: 404, y1: 262 };
const Y = scaleLinear([-0.05, 1.2], [TOP.y0, TOP.y1]);
const U = scaleLinear([-25, 25], [BOT.y0, BOT.y1]);

const PLANS = {
  gentle: { t0: 0.5, dur: 2, dist: 1 },
  fast: { t0: 0.5, dur: 1, dist: 1 },
} as const;

export function PlanFollow({
  initialMode = "pid",
  initialPlan = "gentle",
  modes = "all",
}: {
  initialMode?: TrackMode;
  initialPlan?: keyof typeof PLANS;
  modes?: "ff" | "all";
}) {
  const [mode, setMode] = useState<TrackMode>(initialMode);
  const [plan, setPlan] = useState<keyof typeof PLANS>(initialPlan);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 16);
  const clipTop = `${ids.hatch}-top`;
  const clipBot = `${ids.hatch}-bot`;
  const sim = useMemo(
    () => simulateTracking(mode, PLANS[plan], T),
    [mode, plan],
  );

  // the error, shaded between the plan and the cart
  const band =
    sim.t
      .map(
        (t, k) =>
          `${k ? "L" : "M"}${X(t).toFixed(1)} ${Y(sim.r[k]).toFixed(1)}`,
      )
      .join(" ") +
    " " +
    sim.t
      .map((_, i) => sim.t.length - 1 - i)
      .map((k) => `L${X(sim.t[k]).toFixed(1)} ${Y(sim.x[k]).toFixed(1)}`)
      .join(" ") +
    " Z";

  const options = [
    { value: "pid" as const, label: "PID" },
    { value: "ff" as const, label: "PID + feedforward" },
    ...(modes === "all" ? [{ value: "mpc" as const, label: "MPC" }] : []),
  ];

  return (
    <VizFrame
      title="Follow the plan"
      hint="Change the controller"
      readouts={
        <>
          <Readout
            label="worst error"
            value={`${(sim.worst * 100).toFixed(1)} cm`}
            color={sim.worst < 0.02 ? C.good : C.b}
            big
          />
          <Readout
            label="overshoot"
            value={`${(sim.overshoot * 100).toFixed(1)} cm`}
            color={C.ink}
          />
          <Readout
            label="hardest push"
            value={`${Math.max(...sim.u.map(Math.abs)).toFixed(1)} N`}
            color={C.signal}
          />
        </>
      }
      controls={
        <>
          <Segmented
            label="Controller"
            options={options}
            value={mode}
            onChange={setMode}
          />
          <Segmented
            label="Plan"
            options={[
              { value: "gentle" as const, label: "1 m in 2 s" },
              { value: "fast" as const, label: "1 m in 1 s" },
            ]}
            value={plan}
            onChange={setPlan}
          />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: "the plan", shape: "line" },
            { color: C.ink, label: "cart", shape: "line" },
            { color: mix(C.b, 0.45), label: "tracking error" },
            { color: C.signal, label: "motor command", shape: "line" },
            ...(mode === "ff"
              ? [
                  {
                    color: C.ink2,
                    label: "feedforward part",
                    shape: "line" as const,
                  },
                ]
              : []),
          ]}
        />
      }
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full select-none"
        role="img"
        aria-label="A cart following a planned move, with its tracking error and motor command"
      >
        <g ref={fsRef} />
        <ClipRect id={clipTop} x0={66} x1={540} y0={TOP.y0} y1={TOP.y1} />
        <ClipRect id={clipBot} x0={66} x1={540} y0={BOT.y0} y1={BOT.y1} />

        <Axes
          x={X}
          y={Y}
          xTicks={[0, 1, 2, 3, 4]}
          yTicks={[0, 0.5, 1]}
          xLabel=""
          yLabel="Position (m)"
        />
        <PlotTitle x={70} y={TOP.y1 - 9} size={fs}>
          position
        </PlotTitle>
        <g clipPath={`url(#${clipTop})`}>
          <path d={band} fill={mix(C.b, 0.3)} stroke="none" />
          <path
            d={tracePath(sim.t, sim.r, X, Y, 2)}
            fill="none"
            stroke={C.a}
            strokeWidth={2}
            strokeDasharray="6 4"
          />
          <path
            d={tracePath(sim.t, sim.x, X, Y, 2)}
            fill="none"
            stroke={C.ink}
            strokeWidth={2.2}
          />
        </g>

        <Axes
          x={X}
          y={U}
          xTicks={[0, 1, 2, 3, 4]}
          yTicks={[-20, -10, 0, 10, 20]}
          xLabel="Time (s)"
          yLabel="Push (N)"
        />
        <PlotTitle x={70} y={BOT.y1 - 9} size={fs}>
          motor command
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
          <line x1={66} x2={540} y1={U(0)} y2={U(0)} stroke={C.lineStrong} />
          {mode === "ff" && (
            <path
              d={tracePath(sim.t, sim.ff, X, U, 2)}
              fill="none"
              stroke={C.ink2}
              strokeWidth={1.8}
              strokeDasharray="5 3"
            />
          )}
          <path
            d={tracePath(sim.t, sim.u, X, U, 1)}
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
