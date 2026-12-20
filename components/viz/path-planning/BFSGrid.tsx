"use client";

import { useMemo, useRef, useState } from "react";
import {
  Legend,
  Readout,
  Segmented,
  VizButton,
  VizFrame,
  useInView,
  useReadableFontSize,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { bfs, idx, parseGrid, WALL, type Conn, type Grid } from "./planning";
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
 * Breadth-first search on a grid you can edit. Paint walls, drag the robot and the target,
 * then step or run the search: it explores in rings of equal step count, and the numbers show
 * how many steps each cell is from the start. When it reaches the target it follows the
 * parent pointers back to draw the path.
 */

export const BFS_MAP = [
  "..............",
  "..............",
  "......#.......",
  "......#...#...",
  "......#...#...",
  "......#...#...",
  "..........#...",
  "..............",
  "..............",
];

const W = 560;
const SIZE = 38;
const GEOM: Geom = { x0: (W - 14 * SIZE) / 2, y0: 8, size: SIZE, cols: 14, rows: 9 };
const H = GEOM.y0 + GEOM.rows * SIZE + 8;

export function BFSGrid({
  conn: conn0 = 4,
  arrows: arrows0 = false,
  done: done0 = false,
}: {
  conn?: number;
  arrows?: boolean;
  /** Start with the search already finished. */
  done?: boolean;
}) {
  const [grid, setGrid] = useState<Grid>(() => parseGrid(BFS_MAP));
  const [start, setStart] = useState(() => idx(parseGrid(BFS_MAP), 4, 2));
  const [goal, setGoal] = useState(() => idx(parseGrid(BFS_MAP), 4, 12));
  const [conn, setConn] = useState<Conn>(Number(conn0) === 8 ? 8 : 4);
  const [arrows, setArrows] = useState(Boolean(arrows0));
  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const ids = terrainIds(useSvgIds().hatch);
  const [numRef, fs] = useReadableFontSize<SVGGElement>(10, 16);

  const trace = useMemo(() => bfs(grid, start, goal, conn), [grid, start, goal, conn]);
  const total = trace.order.length;
  const replay = useReplay(total, 16, inView, Boolean(done0));
  const { k, done } = replay;

  // Editing restarts an unfinished search, but keeps a finished one finished (so you can see the path change).
  const edited = (fn: () => void) => {
    fn();
    if (!done) replay.reset();
    else replay.finish();
  };

  const paint = usePaint(svg, GEOM, grid, (g) => edited(() => setGrid(g)), [start, goal]);
  const dragStart = useMarkerDrag(svg, GEOM, grid, goal, (i) => edited(() => setStart(i)));
  const dragGoal = useMarkerDrag(svg, GEOM, grid, start, (i) => edited(() => setGoal(i)));

  const expanded = (i: number) => trace.expandedAt[i] >= 0 && trace.expandedAt[i] < k;
  const seen = (i: number) => trace.discoveredAt[i] !== -2 && trace.discoveredAt[i] <= k;
  const onFrontier = (i: number) => seen(i) && !expanded(i);
  const frontierCount = grid.cells.reduce<number>((n, _, i) => n + (onFrontier(i) ? 1 : 0), 0);
  const found = done && trace.path;
  const s = centre(GEOM, grid, start);
  const t = centre(GEOM, grid, goal);

  return (
    <VizFrame
      title="Breadth-first search"
      hint="Tap cells to build walls · drag the robot or the target"
      readouts={
        <>
          <Readout label="explored" value={`${Math.min(k, total)} cells`} />
          <Readout label="frontier" value={`${frontierCount} cells`} color={C.signal} />
          <Readout
            label="path"
            value={!done ? "searching…" : found ? `${trace.steps} moves` : "no way through"}
            color={!done ? C.ink3 : found ? C.signal : C.b}
            big
          />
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
            <VizButton onClick={replay.reset}>Reset</VizButton>
            <VizButton
              onClick={() =>
                edited(() => setGrid((g) => ({ ...g, cells: g.cells.map((c) => (c === WALL ? 0 : c)) as Grid["cells"] })))
              }
            >
              Clear walls
            </VizButton>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Segmented
              label="Neighbours"
              options={[
                { value: 4, label: "4" },
                { value: 8, label: "8" },
              ]}
              value={conn}
              onChange={(v) => edited(() => setConn(v))}
            />
            <Segmented
              label="Parent arrows"
              options={[
                { value: 0, label: "Hide" },
                { value: 1, label: "Show" },
              ]}
              value={arrows ? 1 : 0}
              onChange={(v) => setArrows(v === 1)}
            />
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: mix(C.signal, 0.45), label: "frontier: found, waiting to be explored" },
            { color: mix(C.signal, 0.2), label: "explored" },
            { color: C.signal, label: "path", shape: "line" },
          ]}
        />
      }
    >
      <div ref={box}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A grid map searched by breadth-first search">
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
              fill={(i) => (onFrontier(i) ? mix(C.signal, 0.36) : expanded(i) ? mix(C.signal, 0.16) : undefined)}
              stroke={(i) => (onFrontier(i) ? C.signal : undefined)}
            />
            <g ref={numRef} fontFamily="var(--font-geist-mono), monospace" fontSize={fs} textAnchor="middle">
              {grid.cells.map((_, i) => {
                if (arrows || !seen(i) || i === start || i === goal) return null;
                const p = centre(GEOM, grid, i);
                return (
                  <text key={i} x={p.x} y={p.y + fs * 0.36} fill={onFrontier(i) ? C.signal : C.ink3} fontWeight={onFrontier(i) ? 600 : 400}>
                    {trace.g[i]}
                  </text>
                );
              })}
            </g>
            {arrows &&
              grid.cells.map((_, i) => {
                if (!seen(i) || i === start) return null;
                const a = centre(GEOM, grid, i);
                const b = centre(GEOM, grid, trace.parent[i]);
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy);
                const ux = dx / len;
                const uy = dy / len;
                // an arrow inside the cell, pointing at its parent
                const from = { x: a.x - ux * SIZE * 0.3, y: a.y - uy * SIZE * 0.3 };
                const to = { x: a.x + ux * SIZE * 0.36, y: a.y + uy * SIZE * 0.36 };
                const hw = 3.8;
                const bx = to.x - ux * 7;
                const by = to.y - uy * 7;
                return (
                  <g key={`a${i}`}>
                    <line x1={from.x} y1={from.y} x2={bx} y2={by} stroke={onFrontier(i) ? C.signal : C.ink2} strokeWidth={1.6} />
                    <path d={`M${to.x} ${to.y} L${bx - uy * hw} ${by + ux * hw} L${bx + uy * hw} ${by - ux * hw} Z`} fill={onFrontier(i) ? C.signal : C.ink2} />
                  </g>
                );
              })}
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

