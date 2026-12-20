"use client";

import { useMemo, useState } from "react";
import { Axes, Legend, Readout, Segmented, Slider, VizFrame, scaleLinear } from "@/components/viz/kit";
import { C, withAlpha } from "@/lib/palette";
import { TRACK, expFilter, kalman1d, rms, trackScenario } from "./estimation";

/**
 * Ten seconds of a 1D Kalman filter. The robot speeds up, cruises and brakes; it knows the speed
 * it commanded, its wheels slip a little (σ = 2 cm per step) and its range sensor is noisy
 * (σ = 25 cm). Tune what the filter assumes about both and compare with an exponential filter
 * that smooths just as hard but doesn't predict.
 */

const W = 560;
const H = 320;
const DATA = trackScenario();
const PX = scaleLinear([0, TRACK.T], [72, 544]);
const PY = scaleLinear([-0.8, 4.6], [272, 20]);
const RAW_RMS = rms(DATA.z, DATA.truth);

const path = (ys: number[]) => ys.map((y, i) => `${i ? "L" : "M"}${PX(DATA.t[i]).toFixed(1)} ${PY(y).toFixed(1)}`).join(" ");
const TRUTH_PATH = path(DATA.truth);

export function KalmanOverTime() {
  const [q, setQ] = useState<number>(TRACK.slip);
  const [r, setR] = useState<number>(TRACK.meas);
  const [compare, setCompare] = useState<"none" | "exp">("none");

  const kf = useMemo(() => kalman1d(DATA.u, DATA.z, q, r, TRACK.guess, TRACK.guessSigma), [q, r]);
  const kEnd = kf.gain[kf.gain.length - 1];
  const ex = useMemo(() => expFilter(DATA.z, kEnd), [kEnd]);
  const kfRms = rms(kf.mean, DATA.truth);
  const exRms = rms(ex, DATA.truth);

  const upper = kf.mean.map((m, i) => m + 2 * kf.sigma[i]);
  const lower = kf.mean.map((m, i) => m - 2 * kf.sigma[i]);
  const band =
    upper.map((y, i) => `${i ? "L" : "M"}${PX(DATA.t[i]).toFixed(1)} ${PY(y).toFixed(1)}`).join(" ") +
    " " +
    lower
      .map((y, i) => [i, y] as const)
      .reverse()
      .map(([i, y]) => `L${PX(DATA.t[i]).toFixed(1)} ${PY(y).toFixed(1)}`)
      .join(" ") +
    " Z";

  return (
    <VizFrame
      title="Ten seconds of Kalman filtering"
      hint="Tune what the filter assumes"
      readouts={
        <>
          <Readout label="raw readings off by" value={`${(RAW_RMS * 100).toFixed(0)} cm`} color={C.a} />
          <Readout label="Kalman filter off by" value={`${(kfRms * 100).toFixed(0)} cm`} color={C.signal} big />
          {compare === "exp" ? (
            <Readout label="exponential filter off by" value={`${(exRms * 100).toFixed(0)} cm`} color={C.ink2} />
          ) : (
            <Readout label="K" value={`${kf.gain[0].toFixed(2)} → ${kEnd.toFixed(2)}`} />
          )}
        </>
      }
      controls={
        <>
          <Slider
            label="Q: slip the filter assumes (σ per step)"
            value={q}
            min={0.005}
            max={0.2}
            step={0.005}
            onChange={setQ}
            format={(v) => `${(v * 100).toFixed(1)} cm`}
            color={C.violet}
          />
          <Slider
            label="R: sensor noise it assumes (σ)"
            value={r}
            min={0.05}
            max={1}
            step={0.05}
            onChange={setR}
            format={(v) => `${(v * 100).toFixed(0)} cm`}
            color={C.a}
          />
          <Segmented
            label="Compare with"
            options={[
              { value: "none" as const, label: "Nothing" },
              { value: "exp" as const, label: `Exponential filter, α = ${kEnd.toFixed(2)}` },
            ]}
            value={compare}
            onChange={setCompare}
          />
        </>
      }
      caption={
        <>
          <Legend
            items={[
              { color: C.ink, label: "true position", shape: "line" },
              { color: C.a, label: "readings" },
              { color: C.signal, label: "Kalman estimate", shape: "line" },
              { color: C.violet, label: "± 2σ of its belief" },
              ...(compare === "exp" ? [{ color: C.ink3, label: "exponential filter (dashed)", shape: "line" as const }] : []),
            ]}
          />
          <p className="mt-1.5">
            Really: wheels slip by σ = {TRACK.slip * 100} cm per step, readings have σ = {TRACK.meas * 100} cm. &quot;Off by&quot; is the
            root-mean-square error.
          </p>
        </>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="True position, noisy readings and a Kalman filter estimate over ten seconds">
        <Axes x={PX} y={PY} xTicks={[0, 2, 4, 6, 8, 10]} yTicks={[0, 1, 2, 3, 4]} xLabel="Time (s)" yLabel="Position (m)" />
        <path d={band} fill={withAlpha(C.violet, 0.16)} stroke="none" />
        <path d={TRUTH_PATH} fill="none" stroke={C.ink} strokeWidth={2} />
        {DATA.z.map((z, i) => (
          <circle key={i} cx={PX(DATA.t[i])} cy={PY(z)} r={2.4} fill={C.a} stroke={C.surface} strokeWidth={0.8} />
        ))}
        {compare === "exp" && <path d={path(ex)} fill="none" stroke={C.ink3} strokeWidth={2} strokeDasharray="5 4" />}
        <path d={path(kf.mean)} fill="none" stroke={C.signal} strokeWidth={2.4} />
      </svg>
    </VizFrame>
  );
}
