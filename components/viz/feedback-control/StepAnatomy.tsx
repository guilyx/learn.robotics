"use client";

import { useMemo, useState } from "react";
import { Readout, Segmented, VizFrame } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { simulatePid, stepMetrics, type PidConfig } from "./cart";
import { StepPlot, type Marker } from "./StepPlot";

/**
 * The anatomy of a step response: rise time, overshoot, settling time and steady-state error,
 * measured and drawn on three different controllers for the cart.
 */

const PRESETS: Record<string, { label: string; cfg: PidConfig; note: string }> =
  {
    gentle: { label: "Gentle", cfg: { kp: 10 }, note: "P only, Kp = 10" },
    quick: {
      label: "Quick",
      cfg: { kp: 40, kd: 4 },
      note: "P and D, Kp = 40, Kd = 4",
    },
    jumpy: {
      label: "Jumpy",
      cfg: { kp: 20, ki: 10 },
      note: "P and I, Kp = 20, Ki = 10",
    },
  };

const EXPLAIN: Record<Marker | "all", string> = {
  all: "Four numbers describe almost any step response. Pick one to see how it's measured.",
  rise: "Rise time: how long it takes to get from 10% to 90% of the way to where it ends up. Small is fast.",
  overshoot:
    "Overshoot: how far past its final value it goes at the peak, as a percentage of the whole move.",
  settling:
    "Settling time: when it enters the shaded band (within 2% of the final value) for the last time and stays there.",
  sse: "Steady-state error: the gap between the target and where it finally settles.",
};

export function StepAnatomy({
  initial = "quick",
}: {
  initial?: keyof typeof PRESETS;
}) {
  const [preset, setPreset] = useState<string>(initial);
  const [focus, setFocus] = useState<Marker | "all">("all");
  const p = PRESETS[preset];
  const sim = useMemo(() => simulatePid({ ...p.cfg, T: 10 }), [p]);
  const m = stepMetrics(sim.t, sim.x, 1, 0);
  const all: Marker[] = ["rise", "overshoot", "settling", "sse"];
  const dim = focus === "all" ? [] : all.filter((k) => k !== focus);

  return (
    <VizFrame
      title="Four numbers for one curve"
      hint="Pick a controller and a measurement"
      readouts={
        <>
          <Readout
            label="rise time"
            value={m.rise === null ? "—" : `${m.rise.toFixed(2)} s`}
            color={C.ink2}
          />
          <Readout
            label="overshoot"
            value={`${(m.overshoot * 100).toFixed(0)}%`}
            color={C.b}
          />
          <Readout
            label="settling time"
            value={m.settling === null ? "never" : `${m.settling.toFixed(2)} s`}
            color={C.violet}
          />
          <Readout
            label="steady-state error"
            value={`${(Math.abs(m.sse) * 100).toFixed(1)} cm`}
            color={C.b}
          />
        </>
      }
      controls={
        <>
          <div className="sm:col-span-2">
            <Segmented
              label="Controller"
              options={Object.entries(PRESETS).map(([value, v]) => ({
                value,
                label: v.label,
              }))}
              value={preset}
              onChange={setPreset}
            />
          </div>
          <div className="sm:col-span-2">
            <Segmented
              label="Show"
              options={[
                { value: "all" as const, label: "All" },
                { value: "rise" as const, label: "Rise" },
                { value: "overshoot" as const, label: "Overshoot" },
                { value: "settling" as const, label: "Settling" },
                { value: "sse" as const, label: "Error" },
              ]}
              value={focus}
              onChange={setFocus}
            />
          </div>
        </>
      }
      caption={
        <span>
          <span className="font-medium text-ink-2">{p.note}.</span>{" "}
          {EXPLAIN[focus]}
        </span>
      }
    >
      <StepPlot
        t={sim.t}
        x={sim.x}
        m={m}
        dim={dim}
        label="A step response with rise time, overshoot, settling time and steady-state error marked"
      />
    </VizFrame>
  );
}
