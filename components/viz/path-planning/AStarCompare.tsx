"use client";

import { useMemo, useRef, useState } from "react";
import {
  Legend,
  Readout,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  useInView,
  useReadableFontSize,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { astar, idx, parseGrid, WALL, type Grid, type Heuristic, type Trace } from "./planning";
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
  useReplay,
  type Geom,
} from "./GridParts";

/**
 * Dijkstra and A* side by side on the same map, one expansion at a time. A* adds a guess of the
 * cost still to go (the heuristic), so it heads for the goal and explores far fewer cells.
 * With `weighted`, a slider multiplies the heuristic (weighted A*): faster, but no longer
 * guaranteed to find the cheapest path.
 */

export const ASTAR_MAP = [
  ".............",
  ".............",
  "......#......",
  "......#......",
  "......#......",
  "......#......",
  "......#......",
  "......#......",
  "......#......",
  ".............",
  ".............",
];

const W = 560;
const SIZE = 20;
const COLS = 13;
const ROWS = 11;
const TOP = 30;
const GAP = (W - 2 * COLS * SIZE) / 3;
const LEFT: Geom = { x0: GAP, y0: TOP, size: SIZE, cols: COLS, rows: ROWS };
const RIGHT: Geom = { x0: 2 * GAP + COLS * SIZE, y0: TOP, size: SIZE, cols: COLS, rows: ROWS };
const H = TOP + ROWS * SIZE + 8;

const HEURISTICS: { value: Heuristic; label: string }[] = [
  { value: "manhattan", label: "Manhattan" },
  { value: "euclidean", label: "Euclidean" },
  { value: "octile", label: "Octile" },
];

export function AStarCompare({ weighted = false, heuristic = "octile" }: { weighted?: boolean; heuristic?: string }) {
  const [grid, setGrid] = useState<Grid>(() => parseGrid(ASTAR_MAP));
  const [start, setStart] = useState(() => idx(parseGrid(ASTAR_MAP), 5, 1));
  const [goal, setGoal] = useState(() => idx(parseGrid(ASTAR_MAP), 5, 11));
  const [h, setH] = useState<Heuristic>(
    heuristic === "manhattan" || heuristic === "euclidean" ? heuristic : "octile",
  );
  const [weight, setWeight] = useState(1);
  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const ids = terrainIds(useSvgIds().hatch);
  const [titleRef, fs] = useReadableFontSize<SVGGElement>(12, 19);

  const w = weighted ? weight : 1;
  const dij = useMemo(() => astar(grid, start, goal, 8, "zero"), [grid, start, goal]);
  const ast = useMemo(() => astar(grid, start, goal, 8, h, w), [grid, start, goal, h, w]);
  const total = Math.max(dij.order.length, ast.order.length);
  const replay = useReplay(total, 14, inView);
  const { k, done } = replay;

  const edited = (fn: () => void) => {
    fn();
    if (!done) replay.reset();
    else replay.finish();
  };
  const setG = (g: Grid) => edited(() => setGrid(g));
  const paintL = usePaint(svg, LEFT, grid, setG, [start, goal]);
  const paintR = usePaint(svg, RIGHT, grid, setG, [start, goal]);
  const startL = useMarkerDrag(svg, LEFT, grid, goal, (i) => edited(() => setStart(i)));
  const startR = useMarkerDrag(svg, RIGHT, grid, goal, (i) => edited(() => setStart(i)));
  const goalL = useMarkerDrag(svg, LEFT, grid, start, (i) => edited(() => setGoal(i)));
  const goalR = useMarkerDrag(svg, RIGHT, grid, start, (i) => edited(() => setGoal(i)));

  const shown = (t: Trace) => Math.min(k, t.order.length);
  const finished = (t: Trace) => k >= t.order.length;
  const extra = ast.path && dij.path ? ast.cost - dij.cost : 0;
  const optimal = Math.abs(extra) < 1e-9;

  const panel = (geom: Geom, t: Trace, title: string, paint: ReturnType<typeof usePaint>, ds: typeof startL, dg: typeof goalL) => {
    const n = shown(t);
    const expanded = (i: number) => t.expandedAt[i] >= 0 && t.expandedAt[i] < n;
    const frontier = (i: number) => t.discoveredAt[i] !== -2 && t.discoveredAt[i] <= n && !expanded(i);
    const s = centre(geom, grid, start);
    const g = centre(geom, grid, goal);
    return (
      <g>
        <text x={geom.x0} y={TOP - 9} fontSize={fs} fontWeight={600} fill={C.ink}>
          {title}
        </text>
        <rect
          x={geom.x0}
          y={geom.y0}
          width={COLS * SIZE}
          height={ROWS * SIZE}
          fill="transparent"
          {...paint.handlers}
          style={{ ...paint.handlers.style, cursor: "crosshair" }}
        />
        <g pointerEvents="none">
          <GridCells
            geom={geom}
            grid={grid}
            ids={ids}
            fill={(i) => (frontier(i) ? mix(C.signal, 0.45) : expanded(i) ? mix(C.signal, 0.2) : undefined)}
          />
          {finished(t) && t.path && <PathLine points={t.path.map((i) => centre(geom, grid, i))} width={2.6} />}
        </g>
        <Grab x={g.x} y={g.y} size={SIZE * 1.4} handlers={dg.handlers}>
          <GoalMarker x={g.x} y={g.y} size={SIZE * 1.3} />
        </Grab>
        <Grab x={s.x} y={s.y} size={SIZE * 1.4} handlers={ds.handlers}>
          <StartMarker x={s.x} y={s.y} size={SIZE * 1.4} />
        </Grab>
      </g>
    );
  };

  const costText = (t: Trace) => (finished(t) ? (t.path ? `cost ${t.cost.toFixed(1)}` : "no path") : "…");

  return (
    <VizFrame
      title={weighted ? "Weighted A*" : "Dijkstra against A*"}
      hint="Tap cells to build walls · drag the robot or the target"
      readouts={
        <>
          <Readout label="Dijkstra explored" value={`${shown(dij)} · ${costText(dij)}`} />
          <Readout label="A* explored" value={`${shown(ast)} · ${costText(ast)}`} color={C.signal} big />
          {finished(ast) && finished(dij) && ast.path && (
            <Readout
              label="A*'s path"
              value={optimal ? "✓ cheapest" : `✗ ${extra.toFixed(1)} more than cheapest`}
              color={optimal ? C.good : C.bad}
            />
          )}
        </>
      }
      controls={
        <>
          <div className="flex flex-wrap items-end gap-2">
            {replay.running ? (
              <VizButton variant="primary" onClick={replay.pause}>
                Pause
              </VizButton>
            ) : (
              <VizButton variant="primary" onClick={replay.run}>
                {done ? "Run again" : k > 0 ? "Resume" : "Run"}
              </VizButton>
            )}
            <VizButton onClick={replay.step} disabled={done}>
              Step
            </VizButton>
            <VizButton onClick={replay.finish}>Skip to end</VizButton>
            <VizButton
              onClick={() =>
                edited(() => setGrid((g) => ({ ...g, cells: g.cells.map((c) => (c === WALL ? 0 : c)) as Grid["cells"] })))
              }
            >
              Clear walls
            </VizButton>
          </div>
          <div className="flex flex-col gap-3">
            <Segmented label="A*'s guess of the cost to go (h)" options={HEURISTICS} value={h} onChange={(v) => edited(() => setH(v))} />
            {weighted && (
              <Slider
                label="Weight on the guess (w)"
                value={weight}
                min={1}
                max={5}
                step={0.25}
                onChange={(v) => edited(() => setWeight(v))}
                format={(v) => `× ${v.toFixed(2)}`}
              />
            )}
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: mix(C.signal, 0.45), label: "frontier" },
            { color: mix(C.signal, 0.25), label: "explored" },
            { color: C.signal, label: "path", shape: "line" },
          ]}
        />
      }
    >
      <div ref={box}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Dijkstra's algorithm and A* searching the same map side by side">
          <TerrainDefs ids={ids} size={SIZE} />
          <g ref={titleRef}>
            {panel(LEFT, dij, "Dijkstra", paintL, startL, goalL)}
            {panel(RIGHT, ast, weighted && weight > 1 ? `Weighted A* (w = ${weight})` : "A*", paintR, startR, goalR)}
          </g>
        </svg>
      </div>
    </VizFrame>
  );
}
