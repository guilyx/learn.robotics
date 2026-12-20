"use client";

import { useMemo, useState } from "react";
import { Axes, Legend, Readout, Slider, VizFrame, scaleLinear } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { TILT, complementary, gyroOnly, rms, tiltScenario } from "./estimation";

/**
 * Tilt from an IMU. The gyro is smooth but its small bias adds up into drift; the
 * accelerometer never drifts but shakes. A complementary filter trusts the gyro over short
 * times and lets the accelerometer pull it back over long times.
 */

const W = 560;
const H = 300;
const DATA = tiltScenario();
const GYRO = gyroOnly(DATA.gyro, TILT.dt, DATA.truth[0]);
const PX = scaleLinear([0, TILT.T], [72, 544]);
const PY = scaleLinear([-22, 42], [252, 22]);

const path = (ys: number[]) => ys.map((y, i) => `${i ? "L" : "M"}${PX(DATA.t[i]).toFixed(1)} ${PY(Math.max(-22, Math.min(42, y))).toFixed(1)}`).join(" ");
const ACC_PATH = path(DATA.acc);
const GYRO_PATH = path(GYRO);
const TRUTH_PATH = path(DATA.truth);
const ACC_RMS = rms(DATA.acc, DATA.truth);
const GYRO_END = GYRO[GYRO.length - 1] - DATA.truth[DATA.truth.length - 1];

export function TiltFusion({ initialAlpha = 0.95 }: { initialAlpha?: number }) {
  const [alpha, setAlpha] = useState(Number(initialAlpha));
  const blend = useMemo(() => complementary(DATA.gyro, DATA.acc, TILT.dt, alpha, DATA.truth[0]), [alpha]);
  const err = rms(blend, DATA.truth);

  return (
    <VizFrame
      title="Tilt from a gyro and an accelerometer"
      hint="Change how much to trust the gyro"
      readouts={
        <>
          <Readout label="accelerometer alone" value={`${ACC_RMS.toFixed(1)}° off`} color={C.a} />
          <Readout label="gyro alone" value={`ends ${GYRO_END.toFixed(0)}° off`} color={C.a} />
          <Readout label="blend" value={`${err.toFixed(1)}° off`} color={err < 2 ? C.good : C.signal} big />
        </>
      }
      controls={
        <Slider
          label="α: trust in the gyro"
          value={alpha}
          min={0.5}
          max={1}
          step={0.005}
          onChange={setAlpha}
          format={(a) => a.toFixed(3)}
        />
      }
      caption={
        <>
          <Legend
            items={[
              { color: C.ink, label: "true tilt", shape: "line" },
              { color: C.a, label: "accelerometer (thin) and gyro alone (dashed)", shape: "line" },
              { color: C.signal, label: "complementary filter", shape: "line" },
            ]}
          />
          <p className="mt-1.5">&quot;Off&quot; is the root-mean-square error over the 10 s. Sensors read 50 times a second.</p>
        </>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Tilt angle over time from an accelerometer, a gyro and a complementary filter">
        <Axes x={PX} y={PY} xTicks={[0, 2, 4, 6, 8, 10]} yTicks={[-20, -10, 0, 10, 20, 30, 40]} xLabel="Time (s)" yLabel="Tilt (°)" />
        <path d={ACC_PATH} fill="none" stroke={mix(C.a, 0.55)} strokeWidth={1} />
        <path d={GYRO_PATH} fill="none" stroke={C.a} strokeWidth={2} strokeDasharray="6 4" />
        <path d={TRUTH_PATH} fill="none" stroke={C.ink} strokeWidth={2.2} />
        <path d={path(blend)} fill="none" stroke={C.signal} strokeWidth={2.2} />
      </svg>
    </VizFrame>
  );
}
