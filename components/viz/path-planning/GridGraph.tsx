"use client";

import { useRef, useState } from "react";
import { Readout, Segmented, VizFrame, useSvgIds } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { graphSize, idx, neighbours, parseGrid, WALL, type Conn, type Grid } from "./planning";
import { Grab, GridCells, StartMarker, TerrainDefs, centre, terrainIds, useMarkerDrag, usePaint, type Geom } from "./GridParts";

/**
 * The same map two ways: as a grid of free and blocked cells, and as a graph where every free
 * cell is a node and every legal move between neighbours is an edge. Drag the robot to see its
 * neighbours; tap cells to add or remove walls; switch between 4 and 8 neighbours.
 */

const MAP = ["........", "..#.....", "..#..##.", "..#.....", "........"];

const W = 560;
const SIZE = 56;
const GEOM: Geom = { x0: (W - 8 * SIZE) / 2, y0: 10, size: SIZE, cols: 8, rows: 5 };
const H = GEOM.y0 + GEOM.rows * SIZE + 10;

export function GridGraph({ conn: conn0 = 4 }: { conn?: number }) {
  const [grid, setGrid] = useState<Grid>(() => parseGrid(MAP));
  const [robot, setRobot] = useState(() => idx(parseGrid(MAP), 2, 3));
  const [conn, setConn] = useState<Conn>(Number(conn0) === 8 ? 8 : 4);
  const [view, setView] = useState<"map" | "graph">("map");
  const svg = useRef<SVGSVGElement>(null);
  const ids = terrainIds(useSvgIds().hatch);

  const paint = usePaint(svg, GEOM, grid, setGrid, [robot]);
  const drag = useMarkerDrag(svg, GEOM, grid, -1, setRobot);

  const size = graphSize(grid, conn);
  const near = neighbours(grid, robot, conn).map((n) => n.j);
  const r = centre(GEOM, grid, robot);
  const graph = view === "graph";

  // every edge once (i < j)
  const edges: [number, number][] = [];
  grid.cells.forEach((k, i) => {
    if (k === WALL) return;
    for (const { j } of neighbours(grid, i, conn)) if (i < j) edges.push([i, j]);
  });

  const fade = { transition: "opacity 350ms ease" };

  return (
    <VizFrame
      title="A map is a graph"
      hint="Drag the robot · tap cells to add walls"
      readouts={
        <>
          <Readout label="nodes (free cells)" value={size.nodes} />
          <Readout label="edges (moves)" value={size.edges} />
          <Readout label="robot's neighbours" value={near.length} color={C.signal} big />
        </>
      }
      controls={
        <>
          <Segmented
            label="Show it as"
            options={[
              { value: "map", label: "Map" },
              { value: "graph", label: "Graph" },
            ]}
            value={view}
            onChange={setView}
          />
          <Segmented
            label="Neighbours"
            options={[
              { value: 4, label: "4 (no diagonals)" },
              { value: 8, label: "8 (with diagonals)" },
            ]}
            value={conn}
            onChange={setConn}
          />
        </>
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A grid map and the graph of its free cells">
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
          <g style={{ ...fade, opacity: graph ? 0.28 : 1 }}>
            <GridCells geom={GEOM} grid={grid} ids={ids} fill={(i) => (!graph && near.includes(i) ? mix(C.signal, 0.2) : undefined)} />
          </g>
          {/* the graph */}
          <g style={{ ...fade, opacity: graph ? 1 : 0 }}>
            {edges.map(([i, j]) => {
              const a = centre(GEOM, grid, i);
              const b = centre(GEOM, grid, j);
              const mine = i === robot || j === robot;
              return (
                <line
                  key={`${i}-${j}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={mine ? C.signal : C.ink3}
                  strokeWidth={mine ? 3.2 : 1.4}
                  strokeLinecap="round"
                />
              );
            })}
            {grid.cells.map((k, i) => {
              if (k === WALL) return null;
              const p = centre(GEOM, grid, i);
              const mine = near.includes(i);
              return (
                <circle
                  key={i}
                  cx={p.x}
                  cy={p.y}
                  r={mine ? 7 : 5.5}
                  fill={mine ? C.signal : C.surface}
                  stroke={mine ? C.surface : C.ink2}
                  strokeWidth={mine ? 2 : 1.8}
                />
              );
            })}
          </g>
          {/* neighbour arrows in map view */}
          <g style={{ ...fade, opacity: graph ? 0 : 1 }}>
            {near.map((j) => {
              const b = centre(GEOM, grid, j);
              const dx = b.x - r.x;
              const dy = b.y - r.y;
              const len = Math.hypot(dx, dy);
              const ux = dx / len;
              const uy = dy / len;
              const from = { x: r.x + ux * SIZE * 0.36, y: r.y + uy * SIZE * 0.36 };
              const to = { x: b.x - ux * SIZE * 0.18, y: b.y - uy * SIZE * 0.18 };
              const bx = to.x - ux * 8;
              const by = to.y - uy * 8;
              return (
                <g key={j}>
                  <line x1={from.x} y1={from.y} x2={bx} y2={by} stroke={C.signal} strokeWidth={2.2} strokeLinecap="round" />
                  <path d={`M${to.x} ${to.y} L${bx - uy * 4.5} ${by + ux * 4.5} L${bx + uy * 4.5} ${by - ux * 4.5} Z`} fill={C.signal} />
                </g>
              );
            })}
          </g>
        </g>
        <Grab x={r.x} y={r.y} size={SIZE} handlers={drag.handlers}>
          <StartMarker x={r.x} y={r.y} size={SIZE} />
        </Grab>
      </svg>
    </VizFrame>
  );
}
