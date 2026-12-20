"use client";

import { useMemo, useRef, useState } from "react";
import { Legend, Readout, VizFrame, useReadableFontSize, useSvgIds } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { astar, costToGo, heuristic, idx, parseGrid, type Grid, type Heuristic } from "./planning";
import {
  GoalMarker,
  Grab,
  GridCells,
  PathLine,
  StartMarker,
  TerrainDefs,
  centre,
  terrainIds,
  useMarkerDrag,
  usePaint,
  type Geom,
} from "./GridParts";

/**
 * Three guesses of the cost still to go, against the true cost of the cheapest path
 * (8 neighbours, diagonals √2). A guess that comes out bigger than the truth overestimates,
 * which can make A* miss the cheapest path.
 */

const MAP = [
  "...........",
  "...........",
  "....#......",
  "....#......",
  "....#......",
  "....#......",
  "...........",
  "...........",
];

const W = 560;
const SIZE = 28;
const GEOM: Geom = { x0: 10, y0: 12, size: SIZE, cols: 11, rows: 8 };
const H = GEOM.y0 + GEOM.rows * SIZE + 12;
const BX0 = GEOM.x0 + GEOM.cols * SIZE + 26; // bars area
const BX1 = W - 12;

const ROWS_H: { key: Heuristic | "true"; label: string }[] = [
  { key: "true", label: "true cost to go" },
  { key: "manhattan", label: "Manhattan" },
  { key: "euclidean", label: "Euclidean" },
  { key: "octile", label: "Octile" },
];

export function HeuristicBars() {
  const [grid, setGrid] = useState<Grid>(() => parseGrid(MAP));
  const [robot, setRobot] = useState(() => idx(parseGrid(MAP), 6, 1));
  const [goal, setGoal] = useState(() => idx(parseGrid(MAP), 1, 9));
  const svg = useRef<SVGSVGElement>(null);
  const ids = terrainIds(useSvgIds().hatch);
  const [textRef, fs] = useReadableFontSize<SVGGElement>(11, 18);

  const paint = usePaint(svg, GEOM, grid, setGrid, [robot, goal]);
  const dragRobot = useMarkerDrag(svg, GEOM, grid, goal, setRobot);
  const dragGoal = useMarkerDrag(svg, GEOM, grid, robot, setGoal);

  const truth = useMemo(() => costToGo(grid, goal, 8)[robot], [grid, goal, robot]);
  const path = useMemo(() => astar(grid, robot, goal, 8, "octile").path, [grid, robot, goal]);
  const values = ROWS_H.map((r) => (r.key === "true" ? truth : heuristic(r.key, grid, robot, goal)));
  const reachable = Number.isFinite(truth);
  const vmax = Math.max(1, ...values.filter(Number.isFinite));
  const overs = ROWS_H.filter((r, k) => r.key !== "true" && reachable && values[k] > truth + 1e-9).map((r) => r.label);

  const s = centre(GEOM, grid, robot);
  const g = centre(GEOM, grid, goal);
  const rowH = (H - 24) / 4;
  const barW = BX1 - BX0 - 4 * fs;

  return (
    <VizFrame
      title="Guessing the cost to go"
      hint="Drag the robot or the target · tap cells for walls"
      readouts={
        <Readout
          label="overestimates here"
          value={!reachable ? "goal unreachable" : overs.length ? overs.join(", ") : "none"}
          color={overs.length ? C.b : C.ink}
          big
        />
      }
      caption={
        <Legend
          items={[
            { color: C.ink, label: "cheapest path and its true cost", shape: "line" },
            { color: C.signal, label: "guess at or under the truth" },
            { color: C.b, label: "guess over the truth" },
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Heuristic estimates compared with the true cost to the goal">
        <TerrainDefs ids={ids} size={SIZE} />
        <rect
          x={GEOM.x0}
          y={GEOM.y0}
          width={GEOM.cols * SIZE}
          height={GEOM.rows * SIZE}
          fill="transparent"
          {...paint.handlers}
          style={{ ...paint.handlers.style, cursor: "crosshair" }}
        />
        <g pointerEvents="none">
          <GridCells geom={GEOM} grid={grid} ids={ids} />
          {path && <PathLine points={path.map((i) => centre(GEOM, grid, i))} color={C.ink} width={2.2} />}
        </g>
        <Grab x={g.x} y={g.y} size={SIZE} handlers={dragGoal.handlers}>
          <GoalMarker x={g.x} y={g.y} size={SIZE} />
        </Grab>
        <Grab x={s.x} y={s.y} size={SIZE} handlers={dragRobot.handlers}>
          <StartMarker x={s.x} y={s.y} size={SIZE * 1.2} />
        </Grab>

        {/* the bars */}
        <g ref={textRef} fontSize={fs}>
          {ROWS_H.map((r, k) => {
            const v = values[k];
            const y = 12 + k * rowH;
            const isTruth = r.key === "true";
            const over = !isTruth && reachable && v > truth + 1e-9;
            const color = isTruth ? C.ink : over ? C.b : C.signal;
            const len = Number.isFinite(v) ? (v / vmax) * barW : 0;
            const bh = Math.max(10, fs * 0.9);
            const by = y + fs + 6;
            const tx = BX0 + (truth / vmax) * barW;
            const labelX = BX0 + Math.max(2, len, reachable ? (truth / vmax) * barW : 0) + 6;
            return (
              <g key={r.key}>
                <text x={BX0} y={y + fs} fill={isTruth ? C.ink : C.ink2} fontWeight={isTruth ? 600 : 500}>
                  {r.label}
                </text>
                <rect x={BX0} y={by} width={Math.max(2, len)} height={bh} rx={3} fill={color} />
                {reachable && !isTruth && (
                  <line x1={tx} x2={tx} y1={by - 4} y2={by + bh + 4} stroke={C.ink} strokeWidth={1.6} strokeDasharray="3 2" />
                )}
                <text
                  x={labelX}
                  y={by + bh * 0.82}
                  fill={isTruth ? C.ink : over ? C.b : C.signal}
                  fontFamily="var(--font-geist-mono), monospace"
                  fontWeight={600}
                >
                  {Number.isFinite(v) ? v.toFixed(2) : "∞"}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </VizFrame>
  );
}
