"use client";

import { useMemo, useState } from "react";
import {
  Axes,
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
import { CART, simulatePid, stepMetrics, tracePath } from "./cart";
import { ClipRect, PlotTitle } from "./parts";

/**
 * PID on the cart. The top plot is where the cart goes; the bottom plot splits the motor
 * command into its three parts, so you can see which term is doing what, and when.
 */

const W = 560;
const H = 482;
const T = 8;
const TARGET = 1;
const X = scaleLinear([0, T], [66, 540]);
const TOP = { y0: 196, y1: 26 };
const BOT = { y0: 424, y1: 262 };
const Y = scaleLinear([0, 1.8], [TOP.y0, TOP.y1]);
const U = scaleLinear([-25, 25], [BOT.y0, BOT.y1]);
const NOISE = 0.003;

export function PidPlayground({
  kp: kp0 = 20,
  ki: ki0 = 0,
  kd: kd0 = 0,
  terms = "PID",
  showNoise = false,
  showFilter = false,
}: {
  kp?: number;
  ki?: number;
  kd?: number;
  terms?: "PI" | "PID";
  showNoise?: boolean;
  showFilter?: boolean;
}) {
  const [kp, setKp] = useState(Number(kp0));
  const [ki, setKi] = useState(Number(ki0));
  const [kd, setKd] = useState(Number(kd0));
  const [noise, setNoise] = useState(showFilter ? NOISE : 0);
  const [filter, setFilter] = useState(0);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 16);
  const clipTop = `${ids.hatch}-top`;
  const clipBot = `${ids.hatch}-bot`;
  const useD = terms === "PID";

  const sim = useMemo(
    () =>
      simulatePid({
        kp,
        ki,
        kd: useD ? kd : 0,
        T,
        target: TARGET,
        noise,
        dFilter: filter,
      }),
    [kp, ki, kd, useD, noise, filter],
  );
  const m = stepMetrics(sim.t, sim.x, TARGET, 0);
  const every = noise > 0 ? 1 : 2;

  return (
    <VizFrame
      title={useD ? "P, I and D, term by term" : "P and I, term by term"}
      hint="Move the gains"
      readouts={
        <>
          <Readout
            label="overshoot"
            value={`${(m.overshoot * 100).toFixed(0)}%`}
            color={m.overshoot > 0.1 ? C.b : C.ink}
          />
          <Readout
            label="gap after 8 s"
            value={`${(Math.abs(TARGET - sim.x[sim.x.length - 1]) * 100).toFixed(1)} cm`}
            color={
              Math.abs(TARGET - sim.x[sim.x.length - 1]) < 0.01 ? C.good : C.b
            }
          />
          <Readout
            label="settles"
            value={
              m.settling === null
                ? "not yet"
                : `after ${m.settling.toFixed(1)} s`
            }
            color={C.ink2}
          />
        </>
      }
      controls={
        <>
          <Slider
            label="Kp (proportional)"
            value={kp}
            min={0}
            max={80}
            step={1}
            onChange={setKp}
            format={(v) => v.toFixed(0)}
            color={C.b}
          />
          <Slider
            label="Ki (integral)"
            value={ki}
            min={0}
            max={60}
            step={1}
            onChange={setKi}
            format={(v) => v.toFixed(0)}
            color={C.violet}
          />
          {useD && (
            <Slider
              label="Kd (derivative)"
              value={kd}
              min={0}
              max={20}
              step={0.5}
              onChange={setKd}
              format={(v) => v.toFixed(1)}
              color={C.grad}
            />
          )}
          {(showNoise || showFilter) && (
            <Segmented
              label="Sensor noise"
              options={[
                { value: 0, label: "None" },
                { value: NOISE, label: "3 mm" },
              ]}
              value={noise}
              onChange={setNoise}
            />
          )}
          {showFilter && (
            <Segmented
              label="Filter on the D term"
              options={[
                { value: 0, label: "Off" },
                { value: 0.05, label: "0.05 s" },
              ]}
              value={filter}
              onChange={setFilter}
            />
          )}
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.b, label: "P term", shape: "line" },
            { color: C.violet, label: "I term", shape: "line" },
            ...(useD
              ? [{ color: C.grad, label: "D term", shape: "line" as const }]
              : []),
            {
              color: C.signal,
              label: "motor command (their sum, limited to ±20 N)",
              shape: "line",
            },
          ]}
        />
      }
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full select-none"
        role="img"
        aria-label="A PID step response with the P, I and D contributions plotted underneath"
      >
        <g ref={fsRef} />
        <ClipRect id={clipTop} x0={66} x1={540} y0={TOP.y0} y1={TOP.y1} />
        <ClipRect id={clipBot} x0={66} x1={540} y0={BOT.y0} y1={BOT.y1} />

        {/* position */}
        <Axes
          x={X}
          y={Y}
          xTicks={[0, 2, 4, 6, 8]}
          yTicks={[0, 0.5, 1, 1.5]}
          xLabel=""
          yLabel="Position (m)"
        />
        <PlotTitle x={70} y={TOP.y1 - 9} size={fs}>
          cart position
        </PlotTitle>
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
          y={Y(TARGET) - 6}
          anchor="end"
          color={C.a}
          size={fs - 1}
          weight={600}
        >
          target
        </Label>

        {/* the three terms */}
        <Axes
          x={X}
          y={U}
          xTicks={[0, 2, 4, 6, 8]}
          yTicks={[-20, -10, 0, 10, 20]}
          xLabel="Time (s)"
          yLabel="Push (N)"
        />
        <PlotTitle x={70} y={BOT.y1 - 9} size={fs}>
          what each term asks for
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
          <path
            d={tracePath(sim.t, sim.p, X, U, every)}
            fill="none"
            stroke={C.b}
            strokeWidth={1.6}
          />
          <path
            d={tracePath(sim.t, sim.i, X, U, every)}
            fill="none"
            stroke={C.violet}
            strokeWidth={1.8}
          />
          {useD && (
            <path
              d={tracePath(sim.t, sim.d, X, U, every)}
              fill="none"
              stroke={C.grad}
              strokeWidth={1.6}
            />
          )}
          <path
            d={tracePath(sim.t, sim.u, X, U, every)}
            fill="none"
            stroke={C.signal}
            strokeWidth={2.6}
          />
        </g>
        <Label x={536} y={U(20) - 5} anchor="end" color={C.ink3} size={fs - 1}>
          motor limit
        </Label>
      </svg>
    </VizFrame>
  );
}
