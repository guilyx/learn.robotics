"use client";

import { useMemo, useState } from "react";
import { Readout, Slider, VizFrame } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { simulatePid, stepMetrics } from "./cart";
import { StepPlot } from "./StepPlot";

/**
 * Tune the cart's PID to hit three targets at once. The controller clamps its I term at ±3 N
 * (anti-windup), as in the last lesson.
 */

export const SPEC = { overshoot: 0.1, settling: 2, sse: 0.01 };
export const TUNE_LIMIT = 3;

export function tuneMetrics(kp: number, ki: number, kd: number) {
  const sim = simulatePid({ kp, ki, kd, T: 10, iLimit: TUNE_LIMIT });
  return { sim, m: stepMetrics(sim.t, sim.x, 1, 0) };
}

function Check({
  ok,
  label,
  value,
  goal,
}: {
  ok: boolean;
  label: string;
  value: string;
  goal: string;
}) {
  return (
    <Readout
      label={`${label} (goal ${goal})`}
      value={`${value} ${ok ? "✓" : "✗"}`}
      color={ok ? C.good : C.bad}
    />
  );
}

export function TuneChallenge({
  kp: kp0 = 10,
  ki: ki0 = 0,
  kd: kd0 = 0,
}: {
  kp?: number;
  ki?: number;
  kd?: number;
}) {
  const [kp, setKp] = useState(Number(kp0));
  const [ki, setKi] = useState(Number(ki0));
  const [kd, setKd] = useState(Number(kd0));
  const { sim, m } = useMemo(() => tuneMetrics(kp, ki, kd), [kp, ki, kd]);

  const okO = m.overshoot < SPEC.overshoot;
  const okS = m.settling !== null && m.settling < SPEC.settling;
  const okE = Math.abs(m.sse) < SPEC.sse;
  const all = okO && okS && okE;

  return (
    <VizFrame
      title="Tune it"
      hint="Hit all three goals"
      readouts={
        <>
          <Check
            ok={okO}
            label="overshoot"
            value={`${(m.overshoot * 100).toFixed(1)}%`}
            goal="< 10%"
          />
          <Check
            ok={okS}
            label="settling"
            value={m.settling === null ? "never" : `${m.settling.toFixed(2)} s`}
            goal="< 2 s"
          />
          <Check
            ok={okE}
            label="error"
            value={`${(Math.abs(m.sse) * 100).toFixed(1)} cm`}
            goal="< 1 cm"
          />
          {all && <Readout label="result" value="Tuned ✓" color={C.good} big />}
        </>
      }
      controls={
        <>
          <Slider
            label="Kp (proportional)"
            value={kp}
            min={0}
            max={100}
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
        </>
      }
      caption="The cart on its ramp, moving from 0 to 1 m. The controller clamps its I term at ±3 N so it can't wind up. The shaded band is ±2% around where the cart ends up."
    >
      <StepPlot
        t={sim.t}
        x={sim.x}
        m={m}
        show={["overshoot", "settling", "sse"]}
        yMax={1.6}
        label="The cart's step response with your gains, with overshoot, settling time and error marked"
      />
    </VizFrame>
  );
}
