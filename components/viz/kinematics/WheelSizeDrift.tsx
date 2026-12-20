"use client";

import { useState } from "react";
import { Axes, Label, Legend, Readout, RobotGlyph, Slider, VizFrame, scaleLinear } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { deg } from "@/lib/sim";
import { arcPose } from "./kin";

/**
 * The robot turns both wheels at the same rate and believes it's driving straight.
 * But its right wheel is slightly smaller than it thinks, so it really drives a long, slow arc.
 * The heading error grows with distance, and the position error grows faster still.
 */

const W = 560;
const B = 0.4; // m between the wheels
const PX = 50;
const X = scaleLinear([-0.6, W / PX - 0.6], [0, W]);
const TOP = 26;
const Y = scaleLinear([-2.75, 0.5], [TOP + 3.25 * PX, TOP]);
const PLOT = { t: 222, b: 330 };
const H = PLOT.b + 44;
const DX = scaleLinear([0, 10], [70, 540]);
const EY = scaleLinear([0, 2.5], [PLOT.b, PLOT.t]);

/** Where the robot really is after it believes it has driven d metres straight. */
function truth(d: number, e: number) {
  // both wheels turn as if driving 1 m/s; the right one covers (1 − e) of that
  return arcPose({ x: 0, y: 0, theta: 0 }, 1 - e / 2, -e / B, d);
}

export function WheelSizeDrift({ error = 1, distance = 0 }: { error?: number; distance?: number }) {
  const [e, setE] = useState(Number(error));
  const [d, setD] = useState(Number(distance));
  const frac = e / 100;
  const real = truth(d, frac);
  const off = Math.hypot(real.x - d, real.y);
  const headingOff = Math.abs(deg(real.theta));

  const truePath = Array.from({ length: 81 }, (_, i) => truth((i / 80) * d, frac))
    .map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`)
    .join(" ");
  const curve = Array.from({ length: 101 }, (_, i) => {
    const dd = (i / 100) * 10;
    const p = truth(dd, frac);
    return `${i ? "L" : "M"}${DX(dd).toFixed(1)} ${EY(Math.min(2.5, Math.hypot(p.x - dd, p.y))).toFixed(1)}`;
  }).join(" ");

  const offText = off < 1 ? `${(off * 100).toFixed(0)} cm` : `${off.toFixed(2)} m`;

  return (
    <VizFrame
      title="A slightly small wheel"
      hint="Drive further · change the wheel error"
      readouts={
        <>
          <Readout label="heading off by" value={`${headingOff.toFixed(1)}°`} color={C.b} />
          <Readout label="position off by" value={offText} color={C.b} big />
        </>
      }
      controls={
        <>
          <Slider label="Distance driven" value={d} min={0} max={10} step={0.1} onChange={setD} format={(v) => `${v.toFixed(1)} m`} />
          <Slider label="Right wheel smaller by" value={e} min={0} max={2} step={0.1} onChange={setE} format={(v) => `${v.toFixed(1)}%`} color={C.b} />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "where the robot thinks it is: straight ahead", shape: "line" },
            { color: C.ink, label: "where it really is", shape: "line" },
            { color: C.b, label: "the error", shape: "line" },
          ]}
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot that believes it drives straight but curves because one wheel is smaller">
        {Array.from({ length: 11 }, (_, i) => (
          <g key={i}>
            <line x1={X(i)} x2={X(i)} y1={TOP} y2={Y(-2.75)} stroke={C.line} />
            {i % 2 === 0 && (
              <text x={X(i)} y={TOP - 8} textAnchor="middle" fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
                {i} m
              </text>
            )}
          </g>
        ))}
        {[-2, -1, 0].map((g) => (
          <line key={g} y1={Y(g)} y2={Y(g)} x1={0} x2={W} stroke={C.line} />
        ))}

        <line x1={X(0)} y1={Y(0)} x2={X(d)} y2={Y(0)} stroke={C.signal} strokeWidth={2.4} />
        {d > 0 && <path d={truePath} fill="none" stroke={C.ink} strokeWidth={2.2} />}
        {off > 0.01 && <line x1={X(d)} y1={Y(0)} x2={X(real.x)} y2={Y(real.y)} stroke={C.b} strokeWidth={2} strokeDasharray="4 4" />}
        <RobotGlyph x={X(0)} y={Y(0)} theta={0} r={10} variant="ghost" />
        <RobotGlyph x={X(d)} y={Y(0)} theta={0} r={10} variant="estimate" />
        <RobotGlyph x={X(real.x)} y={Y(real.y)} theta={real.theta} r={10} />
        {off > 0.15 && (
          <Label x={(X(d) + X(real.x)) / 2 - 12} y={(Y(0) + Y(real.y)) / 2 + 4} anchor="end" color={C.b} weight={600} size={12}>
            {offText}
          </Label>
        )}

        {/* error against distance */}
        <Axes x={DX} y={EY} xTicks={[0, 2, 4, 6, 8, 10]} yTicks={[0, 0.5, 1, 1.5, 2, 2.5]} xLabel="distance driven (m)" yLabel="off by (m)" />
        <path d={curve} fill="none" stroke={C.b} strokeWidth={2.2} />
        <circle cx={DX(d)} cy={EY(Math.min(2.5, off))} r={5.5} fill={C.b} stroke={C.surface} strokeWidth={1.5} />
      </svg>
    </VizFrame>
  );
}
