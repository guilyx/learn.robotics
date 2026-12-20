"use client";

import { useMemo, useRef, useState } from "react";
import { Legend, Readout, Segmented, VizButton, VizFrame, useInView, useSvgIds } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { astar, bfs, idx, parseGrid, CARPET, FLOOR, MUD, WALL, type Grid, type Kind } from "./planning";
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
 * Dijkstra's algorithm on a grid with terrain. Floor costs 1 per metre, carpet 2, mud 5;
 * diagonal moves are √2 times as long. The search always expands the cheapest cell on its
 * frontier, so the shading (cost so far) grows outwards in order. Compare its path with the
 * fewest-moves path from BFS.
 */

export const TERRAIN_MAP = [
  "................",
  "....cccccccc....",
  "....cccccccc....",
  "......mmmm......",
  "....mmmmmmmm....",
  "....mmmmmmmm....",
  "......mmmm......",
  "................",
  "....########....",
  "................",
];

const W = 560;
const SIZE = 33;
const GEOM: Geom = { x0: (W - 16 * SIZE) / 2, y0: 8, size: SIZE, cols: 16, rows: 10 };
const H = GEOM.y0 + GEOM.rows * SIZE + 8;

const BRUSHES: { value: Kind; label: string }[] = [
  { value: FLOOR, label: "Floor · 1" },
  { value: CARPET, label: "Carpet · 2" },
  { value: MUD, label: "Mud · 5" },
  { value: WALL, label: "Wall" },
];

const fmt = (v: number) => v.toFixed(1);

export function DijkstraGrid() {
  const [grid, setGrid] = useState<Grid>(() => parseGrid(TERRAIN_MAP));
  const [start, setStart] = useState(() => idx(parseGrid(TERRAIN_MAP), 4, 1));
  const [goal, setGoal] = useState(() => idx(parseGrid(TERRAIN_MAP), 4, 14));
  const [brush, setBrush] = useState<Kind>(MUD);
  const [compare, setCompare] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const ids = terrainIds(useSvgIds().hatch);

  const trace = useMemo(() => astar(grid, start, goal, 8, "zero"), [grid, start, goal]);
  const fewest = useMemo(() => bfs(grid, start, goal, 8), [grid, start, goal]);
  const total = trace.order.length;
  const replay = useReplay(total, 20, inView);
  const { k, done } = replay;

  const edited = (fn: () => void) => {
    fn();
    if (!done) replay.reset();
    else replay.finish();
  };
  const paint = usePaint(svg, GEOM, grid, (g) => edited(() => setGrid(g)), [start, goal], brush);
  const dragStart = useMarkerDrag(svg, GEOM, grid, goal, (i) => edited(() => setStart(i)));
  const dragGoal = useMarkerDrag(svg, GEOM, grid, start, (i) => edited(() => setGoal(i)));

  let gmax = 1;
  for (const i of trace.order) gmax = Math.max(gmax, trace.g[i]);
  const expanded = (i: number) => trace.expandedAt[i] >= 0 && trace.expandedAt[i] < k;
  const onFrontier = (i: number) =>
    trace.discoveredAt[i] !== -2 && trace.discoveredAt[i] <= k && !expanded(i);
  const latest = k > 0 ? trace.g[trace.order[k - 1]] : 0;
  const found = done && trace.path;
  const s = centre(GEOM, grid, start);
  const t = centre(GEOM, grid, goal);

  return (
    <VizFrame
      title="Cheapest first"
      hint="Paint terrain · drag the robot or the target"
      readouts={
        <>
          <Readout label="explored" value={`${Math.min(k, total)} cells`} />
          <Readout label="now exploring cost" value={fmt(latest)} color={C.signal} />
          <Readout
            label="cheapest path"
            value={!done ? "searching…" : found ? `cost ${fmt(trace.cost)}` : "no way through"}
            color={!done ? C.ink3 : found ? C.signal : C.b}
            big
          />
          {compare && fewest.path && (
            <Readout label="fewest-moves path" value={`cost ${fmt(fewest.cost)}`} color={C.ink2} />
          )}
        </>
      }
      controls={
        <>
          <div className="flex flex-col gap-3">
            <Segmented label="Paint with (cost per metre)" options={BRUSHES} value={brush} onChange={setBrush} />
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
              <VizButton onClick={replay.reset}>Reset</VizButton>
            </div>
          </div>
          <Segmented
            label="Fewest-moves path (BFS)"
            options={[
              { value: 0, label: "Hide" },
              { value: 1, label: "Show" },
            ]}
            value={compare ? 1 : 0}
            onChange={(v) => setCompare(v === 1)}
          />
        </>
      }
      caption={
        <Legend
          items={[
            { color: mix(C.signal, 0.12), label: "explored: cheap to reach" },
            { color: mix(C.signal, 0.5), label: "explored: costly to reach" },
            { color: C.signal, label: "cheapest path", shape: "line" },
            ...(compare ? [{ color: C.ink3, label: "fewest moves", shape: "line" as const }] : []),
          ]}
        />
      }
    >
      <div ref={box}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A grid with floor, carpet and mud searched by Dijkstra's algorithm">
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
            <GridCells
              geom={GEOM}
              grid={grid}
              ids={ids}
              fill={(i) =>
                expanded(i)
                  ? mix(C.signal, 0.1 + 0.45 * (trace.g[i] / gmax))
                  : undefined
              }
              stroke={(i) => (onFrontier(i) ? C.signal : undefined)}
            />
            {compare && fewest.path && <PathLine points={fewest.path.map((i) => centre(GEOM, grid, i))} color={C.ink3} width={2.4} dashed />}
            {found && trace.path && <PathLine points={trace.path.map((i) => centre(GEOM, grid, i))} />}
          </g>
          <Grab x={t.x} y={t.y} size={SIZE} handlers={dragGoal.handlers}>
            <GoalMarker x={t.x} y={t.y} size={SIZE} active={dragGoal.dragging} />
          </Grab>
          <Grab x={s.x} y={s.y} size={SIZE} handlers={dragStart.handlers}>
            <StartMarker x={s.x} y={s.y} size={SIZE} />
          </Grab>
        </svg>
      </div>
    </VizFrame>
  );
}
