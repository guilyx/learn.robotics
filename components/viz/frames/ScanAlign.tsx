"use client";

import { useMemo, useState } from "react";
import {
  Axes,
  HatchDefs,
  Legend,
  Obstacle,
  Readout,
  RobotGlyph,
  Segmented,
  Slider,
  VizFrame,
  scaleLinear,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { rad } from "@/lib/sim";
import { CABINET, PILLAR, POSE_A, POSE_B, ROOM, WALLS, misfit, scanFrom, toWorldPoints } from "./room";

/**
 * Two lidar scans of the same room. Scan A was taken from a known pose. Scan B is placed using
 * the heading you choose: only the right heading makes its walls land on scan A's walls.
 */

const W = 560;
const PX = 62;
const ML = (W - ROOM.w * PX) / 2;
const MT = 18;
const MAP_H = ROOM.h * PX;
const X = scaleLinear([0, ROOM.w], [ML, ML + ROOM.w * PX]);
const Y = scaleLinear([0, ROOM.h], [MT + MAP_H, MT]);
const PLOT_TOP = MT + MAP_H + 30;
const PLOT_H = 96;
const H = PLOT_TOP + PLOT_H + 46;
const HMIN = 90;
const HMAX = 150;
const PXs = scaleLinear([HMIN, HMAX], [ML + 44, W - ML - 6]);
const PYs = scaleLinear([0, 0.8], [PLOT_TOP + PLOT_H, PLOT_TOP]);

export function ScanAlign({ heading0 = 100 }: { heading0?: number }) {
  const [deg, setDeg] = useState(Number(heading0));
  const [walls, setWalls] = useState<"hide" | "show">("hide");
  const ids = useSvgIds();

  const { A, rangesB, curve, best } = useMemo(() => {
    const A = toWorldPoints(scanFrom(POSE_A, 11), POSE_A);
    const rangesB = scanFrom(POSE_B, 12);
    const curve: { d: number; m: number }[] = [];
    for (let d = HMIN; d <= HMAX; d++) curve.push({ d, m: misfit(toWorldPoints(rangesB, { ...POSE_B, theta: rad(d) }), A) });
    const best = curve.reduce((b, c) => (c.m < b.m ? c : b));
    return { A, rangesB, curve, best };
  }, []);

  const poseB = { ...POSE_B, theta: rad(deg) };
  const B = toWorldPoints(rangesB, poseB);
  const m = curve.find((c) => c.d === Math.round(deg))?.m ?? misfit(B, A);
  const aligned = Math.abs(deg - best.d) <= 1;
  const curvePath = curve.map((c, i) => `${i ? "L" : "M"}${PXs(c.d).toFixed(1)} ${PYs(c.m).toFixed(1)}`).join(" ");

  return (
    <VizFrame
      title="Do the two scans agree?"
      hint="Change the heading you assume for B"
      readouts={
        <>
          <Readout label="heading at B" value={`${deg.toFixed(0)}°`} color={C.signal} big />
          <Readout label="misfit" value={`${(m * 100).toFixed(0)} cm`} color={aligned ? C.good : C.b} big />
        </>
      }
      controls={
        <>
          <Slider label="Heading you assume at B" value={deg} min={HMIN} max={HMAX} step={1} onChange={setDeg} format={(v) => `${v.toFixed(0)}°`} />
          <Segmented
            label="Real walls"
            options={[
              { value: "hide", label: "Hidden" },
              { value: "show", label: "Shown" },
            ]}
            value={walls}
            onChange={setWalls}
          />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: "scan A, from a known pose" },
            { color: C.signal, label: "scan B, placed with your heading" },
            { color: C.b, label: "misfit: average distance from each B point to the nearest A point", shape: "line" },
          ]}
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Two lidar scans of a room overlaid on one map, and a plot of how badly they disagree for each assumed heading">
        <HatchDefs id={ids.hatch} />
        <defs>
          <clipPath id={`${ids.hatch}-map`}>
            <rect x={X(0) - 12} y={Y(ROOM.h) - 12} width={ROOM.w * PX + 24} height={MAP_H + 24} />
          </clipPath>
        </defs>
        <rect x={X(0)} y={Y(ROOM.h)} width={ROOM.w * PX} height={MAP_H} fill="none" stroke={C.line} />
        {walls === "show" && (
          <g>
            <Obstacle {...worldRect(CABINET, X, Y)} hatchId={ids.hatch} stroke={C.ink3} />
            <Obstacle {...worldRect(PILLAR, X, Y)} hatchId={ids.hatch} stroke={C.ink3} />
            {WALLS.map((w, i) => (
              <line key={i} x1={X(w.a.x)} y1={Y(w.a.y)} x2={X(w.b.x)} y2={Y(w.b.y)} stroke={C.ink3} strokeWidth={2} strokeLinecap="round" />
            ))}
          </g>
        )}
        {A.map((p, i) => (
          <circle key={`a${i}`} cx={X(p.x)} cy={Y(p.y)} r={2.6} fill={C.a} />
        ))}
        <g clipPath={`url(#${ids.hatch}-map)`}>
          {B.map((p, i) => (
            <circle key={`b${i}`} cx={X(p.x)} cy={Y(p.y)} r={2.6} fill={C.signal} />
          ))}
        </g>
        <RobotGlyph x={X(POSE_A.x)} y={Y(POSE_A.y)} theta={POSE_A.theta} r={11} />
        <text x={X(POSE_A.x)} y={Y(POSE_A.y) + 36} textAnchor="middle" fontSize={12} fontWeight={600} fill={C.ink2}>
          A
        </text>
        <RobotGlyph x={X(poseB.x)} y={Y(poseB.y)} theta={poseB.theta} r={9} variant="estimate" />
        <text x={X(poseB.x)} y={Y(poseB.y) + 34} textAnchor="middle" fontSize={12} fontWeight={600} fill={C.signal}>
          B
        </text>

        {/* misfit for every heading */}
        <Axes
          x={PXs}
          y={PYs}
          xTicks={[90, 100, 110, 120, 130, 140, 150]}
          yTicks={[0, 0.4, 0.8]}
          xFormat={(v) => `${v}°`}
          yFormat={(v) => `${(v * 100).toFixed(0)}`}
          xLabel="heading you assume at B"
          yLabel="cm"
        />
        <path d={curvePath} fill="none" stroke={C.b} strokeWidth={2.2} />
        <line x1={PXs(deg)} x2={PXs(deg)} y1={PYs(0)} y2={PYs(m)} stroke={C.signal} strokeDasharray="3 3" />
        <circle cx={PXs(deg)} cy={PYs(m)} r={5.5} fill={C.signal} stroke={C.surface} strokeWidth={1.6} />
      </svg>
    </VizFrame>
  );
}
