"use client";

import { useMemo, useState } from "react";
import { Label, Legend, Obstacle, Readout, Slider, VizFrame, scaleLinear, useSvgIds, HatchDefs } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { FLOOR_BOXES, floorScene, leastSquares, lineY, ransacLine } from "./vision";

/**
 * Depth points from a side slice of a room: floor plus two boxes and some clutter.
 * Top: a least-squares line through every point. Bottom: RANSAC, which votes for the line
 * most points agree with and ignores the rest. Slide the clutter up and watch least squares lift off.
 */

const W = 560;
const PX = 108; // pixels per metre, both axes
const X = scaleLinear([0.3, 4.95], [30, 30 + 4.65 * PX]);
const PANEL_H = 0.95 * PX;
const PANEL_Y = [30, 30 + PANEL_H + 46];
const H = PANEL_Y[1] + PANEL_H + 30;
const THRESH = 0.04;
const yScale = (top: number) => scaleLinear([-0.12, 0.83], [top + PANEL_H, top]);

export function FitShowdown({ initialClutter = 0.3 }: { initialClutter?: number }) {
  const [frac, setFrac] = useState(Number(initialClutter));
  const ids = useSvgIds();
  const pts = useMemo(() => floorScene(frac), [frac]);
  const ls = useMemo(() => leastSquares(pts), [pts]);
  const rs = useMemo(() => ransacLine(pts, 100, THRESH), [pts]);
  const errLs = lineY(ls, 4);
  const errRs = lineY(rs.line, 4);
  const cm = (v: number) => `${Math.abs(v * 100).toFixed(Math.abs(v) < 0.01 ? 1 : 0)} cm ${v >= 0 ? "too high" : "too low"}`;

  const panel = (k: 0 | 1) => {
    const Y = yScale(PANEL_Y[k]);
    const line = k === 0 ? ls : rs.line;
    return (
      <g key={k}>
        <text x={X(0.3)} y={PANEL_Y[k] - 10} fontSize={13} fontWeight={600} fill={C.ink}>
          {k === 0 ? "Least squares: every point pulls on the line" : "RANSAC: the line most points agree with"}
        </text>
        {FLOOR_BOXES.map((b) => (
          <Obstacle key={b.x0} hatchId={ids.hatch} x={X(b.x0)} y={Y(b.h)} width={X(b.x1) - X(b.x0)} height={Y(0) - Y(b.h)} stroke={C.ink3} />
        ))}
        <line x1={X(0.3)} x2={X(4.95)} y1={Y(0)} y2={Y(0)} stroke={C.ink} strokeWidth={1.4} strokeDasharray="6 5" />
        <line x1={X(4)} x2={X(4)} y1={Y(-0.12)} y2={Y(0.83)} stroke={C.line} />
        {pts.map((p, i) => {
          const inlier = k === 1 && rs.inliers[i];
          const outlier = k === 1 && !rs.inliers[i];
          return (
            <circle
              key={i}
              cx={X(p.x)}
              cy={Y(p.y)}
              r={3.6}
              fill={outlier ? C.surface : C.a}
              stroke={outlier ? C.b : C.surface}
              strokeWidth={outlier ? 1.8 : 1}
              opacity={inlier || k === 0 ? 0.9 : 1}
            />
          );
        })}
        <line x1={X(0.3)} x2={X(4.95)} y1={Y(lineY(line, 0.3))} y2={Y(lineY(line, 4.95))} stroke={C.signal} strokeWidth={2.6} />
        <circle cx={X(4)} cy={Y(lineY(line, 4))} r={4.5} fill={C.signal} stroke={C.surface} strokeWidth={1.5} />
        <Label x={X(4) + 8} y={Y(lineY(line, 4)) - 8} anchor="start" color={C.signal} weight={600} size={12}>
          {cm(k === 0 ? errLs : errRs)}
        </Label>
      </g>
    );
  };

  return (
    <VizFrame
      title="Least squares vs. RANSAC"
      hint="Add clutter"
      readouts={
        <>
          <Readout label="floor points" value={pts.filter((p) => p.floor).length} color={C.a} />
          <Readout label="clutter points" value={pts.filter((p) => !p.floor).length} color={C.b} />
          <Readout label="least squares, 4 m ahead" value={cm(errLs)} color={Math.abs(errLs) > 0.03 ? C.b : C.good} />
          <Readout label="RANSAC, 4 m ahead" value={cm(errRs)} color={Math.abs(errRs) > 0.03 ? C.b : C.good} />
        </>
      }
      controls={
        <Slider
          label="Clutter (share of points that aren't floor)"
          value={frac}
          min={0}
          max={0.7}
          step={0.1}
          onChange={setFrac}
          format={(v) => `${Math.round(v * 100)}%`}
        />
      }
      caption={
        <Legend
          items={[
            { color: C.ink, label: "the real floor", shape: "line" },
            { color: C.signal, label: "fitted floor", shape: "line" },
            { color: C.a, label: "depth points (RANSAC: inliers)" },
            { color: C.b, label: "RANSAC's outliers" },
          ]}
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Two line fits through floor points with boxes on the floor">
        <HatchDefs id={ids.hatch} />
        {panel(0)}
        {panel(1)}
        {[1, 2, 3, 4].map((x) => (
          <text key={x} x={X(x)} y={H - 10} textAnchor="middle" fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
            {x} m
          </text>
        ))}
      </svg>
    </VizFrame>
  );
}
