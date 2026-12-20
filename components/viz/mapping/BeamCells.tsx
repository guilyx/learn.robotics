"use client";

import { useMemo, useRef, useState } from "react";
import {
  Label,
  Legend,
  Readout,
  RobotGlyph,
  Segmented,
  VizFrame,
  clamp,
  scaleLinear,
  useReadableFontSize,
  useSvgDrag,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { castRay, inRect, rectSegments, type Rect } from "@/lib/sim";
import { bresenham } from "./world";

/**
 * The inverse sensor model on a coarse grid. One beam: the cells it crosses are probably free, the
 * cell it ends in is probably occupied, the cells beyond learn nothing. With no echo, the whole beam
 * says "free" and nothing says "occupied".
 */

const W = 560;
const CELLM = 0.5; // metres per cell
const NXC = 14;
const NYC = 8;
const PX = 74; // pixels per metre
const M = 6;
const H = NYC * CELLM * PX + 2 * M;
const X = scaleLinear([0, 7], [(W - 7 * PX) / 2, (W + 7 * PX) / 2]);
const Y = scaleLinear([0, 4], [M + 4 * PX, M]);
const MAX_RANGE = 3;

const BOXES: Rect[] = [
  { x0: 0, y0: 0, x1: 7, y1: 0.5 },
  { x0: 0, y0: 3.5, x1: 7, y1: 4 },
  { x0: 0, y0: 0, x1: 0.5, y1: 4 },
  { x0: 6.5, y0: 0, x1: 7, y1: 4 },
  { x0: 3.5, y0: 2.0, x1: 4.5, y1: 3.0 },
  { x0: 5.0, y0: 0.5, x1: 5.5, y1: 1.5 },
];
const SEGS = BOXES.flatMap(rectSegments);
const cellOf = (x: number, y: number): [number, number] => [Math.floor(x / CELLM), Math.floor(y / CELLM)];

type Verdict = 0 | 1 | 2; // 0 untouched, 1 free, 2 occupied

function beamVerdicts(pose: { x: number; y: number }, angles: number[]) {
  const v = new Uint8Array(NXC * NYC);
  const ends: { x: number; y: number; hit: boolean; r: number; a: number }[] = [];
  const [ci, cj] = cellOf(pose.x, pose.y);
  for (const a of angles) {
    const d = castRay(pose, a, SEGS, Infinity);
    const hit = d <= MAX_RANGE;
    // a hair past the surface, so the end lands in the cell that reflected it
    const r = hit ? d + 0.001 : MAX_RANGE;
    const ex = pose.x + r * Math.cos(a);
    const ey = pose.y + r * Math.sin(a);
    const [ei, ej] = cellOf(ex, ey);
    const cells = bresenham(ci, cj, ei, ej);
    cells.forEach(([i, j], k) => {
      if (i < 0 || j < 0 || i >= NXC || j >= NYC) return;
      const idx = j * NXC + i;
      const isEnd = hit && k === cells.length - 1;
      if (isEnd) v[idx] = 2;
      else if (v[idx] === 0) v[idx] = 1;
    });
    ends.push({ x: ex, y: ey, hit, r: hit ? d : MAX_RANGE, a });
  }
  return { v, ends };
}

export function BeamCells() {
  const [pose, setPose] = useState({ x: 1.6, y: 1.4, theta: 0.42 });
  const [mode, setMode] = useState<"one" | "scan">("one");
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12);

  const body = useSvgDrag(svg, (p) => {
    const x = clamp(X.invert(p.x), 0.7, 6.3);
    const y = clamp(Y.invert(p.y), 0.7, 3.3);
    if (!BOXES.some((b) => inRect({ x, y }, b, 0.2))) setPose((s) => ({ ...s, x, y }));
  });
  const handle = useSvgDrag(svg, (p) => setPose((s) => ({ ...s, theta: Math.atan2(-(p.y - Y(s.y)), p.x - X(s.x)) })));

  const angles = useMemo(
    () => (mode === "one" ? [pose.theta] : Array.from({ length: 36 }, (_, i) => pose.theta + (i * Math.PI) / 18)),
    [mode, pose.theta],
  );
  const { v, ends } = useMemo(() => beamVerdicts(pose, angles), [pose, angles]);
  let nFree = 0;
  let nOcc = 0;
  for (const c of v) {
    if (c === 1) nFree++;
    if (c === 2) nOcc++;
  }
  const one = ends[0];

  const cx = X(pose.x);
  const cy = Y(pose.y);
  const HANDLE = 40;
  const hx = cx + Math.cos(pose.theta) * HANDLE;
  const hy = cy - Math.sin(pose.theta) * HANDLE;
  const cellPx = CELLM * PX;

  return (
    <VizFrame
      title="What one beam says about each cell"
      hint="Drag the robot · aim with the orange handle"
      readouts={
        <>
          <Readout label="probably free" value={`${nFree} cells`} color={C.ink2} />
          <Readout label="probably occupied" value={`${nOcc} ${nOcc === 1 ? "cell" : "cells"}`} color={C.ink} />
          {mode === "one" && (
            <Readout label="reading" value={one.hit ? `${one.r.toFixed(2)} m` : "no echo"} color={one.hit ? C.a : C.b} big />
          )}
        </>
      }
      controls={
        <Segmented
          label="Fire"
          options={[
            { value: "one", label: "One beam" },
            { value: "scan", label: "A scan (every 10°)" },
          ]}
          value={mode}
          onChange={setMode}
        />
      }
      caption={
        <Legend
          items={[
            { color: mix(C.ink, 0.2), label: "unknown: nothing learned" },
            { color: mix(C.ink, 0.02), label: "probably free" },
            { color: mix(C.ink, 0.85), label: "probably occupied" },
            { color: C.a, label: `beam (max range ${MAX_RANGE} m)` },
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A grid of cells marked free or occupied by a lidar beam">
          <g ref={fsRef} />
        <defs>
          <pattern id={ids.hatch} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1={0} y1={0} x2={0} y2={7} stroke={C.b} strokeWidth={1.2} opacity={0.7} />
          </pattern>
        </defs>
        {/* cells */}
        {Array.from({ length: NYC }, (_, j) =>
          Array.from({ length: NXC }, (_, i) => {
            const c = v[j * NXC + i] as Verdict;
            const fill = c === 2 ? mix(C.ink, 0.85) : c === 1 ? mix(C.ink, 0.02) : mix(C.ink, 0.2);
            return (
              <rect
                key={`${i}-${j}`}
                x={X(i * CELLM)}
                y={Y((j + 1) * CELLM)}
                width={cellPx}
                height={cellPx}
                fill={fill}
                stroke={C.surface}
                strokeWidth={1.5}
                shapeRendering="crispEdges"
              />
            );
          }),
        )}
        {/* the real obstacles, hatched outlines over the cells */}
        {BOXES.map((b, i) => (
          <rect key={i} {...worldRect(b, X, Y)} fill={`url(#${ids.hatch})`} stroke={C.b} strokeWidth={1.5} />
        ))}
        {/* beams */}
        {ends.map((e, i) => (
          <g key={i}>
            <line x1={cx} y1={cy} x2={X(e.x)} y2={Y(e.y)} stroke={C.a} strokeWidth={mode === "one" ? 2.4 : 1.2} strokeOpacity={mode === "one" ? 1 : 0.6} strokeDasharray={e.hit ? undefined : "5 4"} />
            {e.hit && <circle cx={X(e.x)} cy={Y(e.y)} r={mode === "one" ? 5 : 3} fill={C.a} stroke={C.surface} strokeWidth={1.5} />}
          </g>
        ))}
        {mode === "one" && !one.hit && (
          <Label x={X(one.x)} y={Y(one.y) - 10} color={C.b} weight={600} size={fs}>
            no echo
          </Label>
        )}
        <g {...body.handlers}>
          <circle cx={cx} cy={cy} r={24} fill="transparent" />
          <RobotGlyph x={cx} y={cy} theta={pose.theta} r={13} />
        </g>
        <line x1={cx + Math.cos(pose.theta) * 13} y1={cy - Math.sin(pose.theta) * 13} x2={hx} y2={hy} stroke={C.signal} strokeWidth={1.5} strokeDasharray="2 3" />
        <g {...handle.handlers}>
          <circle cx={hx} cy={hy} r={16} fill="transparent" />
          <circle cx={hx} cy={hy} r={handle.dragging ? 8 : 6.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </g>
      </svg>
    </VizFrame>
  );
}
