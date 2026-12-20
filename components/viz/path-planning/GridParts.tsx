"use client";

import { useRef, useState, type ReactNode, type RefObject } from "react";
import { HatchDefs, RobotGlyph, useAnimationFrame, usePrefersReducedMotion, useSvgDrag } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { CARPET, FLOOR, MUD, WALL, type Grid, type Kind, rc } from "./planning";

/**
 * Drawing parts shared by the grid visuals: cell geometry, terrain, painting with a pointer,
 * draggable start (the robot) and goal (a blue target), and a replay clock for searches.
 */

export interface Geom {
  x0: number;
  y0: number;
  size: number;
  cols: number;
  rows: number;
}

export const cx = (g: Geom, c: number) => g.x0 + (c + 0.5) * g.size;
export const cy = (g: Geom, r: number) => g.y0 + (r + 0.5) * g.size;
export const centre = (geom: Geom, grid: Grid, i: number) => {
  const p = rc(grid, i);
  return { x: cx(geom, p.c), y: cy(geom, p.r) };
};

/** Index of the cell under an SVG point, or −1 outside the grid. */
export function cellAt(g: Geom, p: { x: number; y: number }) {
  const c = Math.floor((p.x - g.x0) / g.size);
  const r = Math.floor((p.y - g.y0) / g.size);
  if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return -1;
  return r * g.cols + c;
}

/** Ids for the hatch and terrain patterns of one <svg>. */
export function terrainIds(base: string) {
  return { hatch: `${base}-hatch`, carpet: `${base}-carpet`, mud: `${base}-mud` };
}

export function TerrainDefs({ ids, size }: { ids: ReturnType<typeof terrainIds>; size: number }) {
  const s = size / 3;
  return (
    <>
      <HatchDefs id={ids.hatch} />
      <defs>
        <pattern id={ids.carpet} width={s} height={s} patternUnits="userSpaceOnUse">
          <circle cx={s / 2} cy={s / 2} r={Math.max(1.1, s * 0.13)} fill={C.b} opacity={0.75} />
        </pattern>
        <pattern id={ids.mud} width={s * 1.5} height={s} patternUnits="userSpaceOnUse">
          <path
            d={`M0 ${s * 0.6} q ${s * 0.375} ${-s * 0.45} ${s * 0.75} 0 t ${s * 0.75} 0`}
            fill="none"
            stroke={C.b}
            strokeWidth={Math.max(1.1, s * 0.12)}
            opacity={0.85}
          />
        </pattern>
      </defs>
    </>
  );
}

/** Background tint for each terrain, before any search shading. */
export const terrainFill = (k: Kind) =>
  k === CARPET ? mix(C.ink3, 0.04) : k === MUD ? mix(C.ink3, 0.1) : k === WALL ? C.surface2 : C.surface;

/**
 * The cells of a grid. `fill(i)` overrides the floor colour (search shading); terrain patterns and
 * walls are drawn on top so they stay visible.
 */
export function GridCells({
  geom,
  grid,
  ids,
  fill,
  stroke,
}: {
  geom: Geom;
  grid: Grid;
  ids: ReturnType<typeof terrainIds>;
  fill?: (i: number) => string | undefined;
  stroke?: (i: number) => string | undefined;
}) {
  const s = geom.size;
  return (
    <g shapeRendering="crispEdges">
      {grid.cells.map((k, i) => {
        const { r, c } = rc(grid, i);
        const x = geom.x0 + c * s;
        const y = geom.y0 + r * s;
        if (k === WALL)
          return (
            <g key={i}>
              <rect x={x} y={y} width={s} height={s} fill={C.surface2} />
              <rect x={x} y={y} width={s} height={s} fill={`url(#${ids.hatch})`} stroke={C.ink3} strokeWidth={0.8} />
            </g>
          );
        const f = fill?.(i) ?? terrainFill(k);
        return (
          <g key={i}>
            <rect x={x} y={y} width={s} height={s} fill={f} stroke={C.line} strokeWidth={0.8} />
            {k === CARPET && <rect x={x} y={y} width={s} height={s} fill={`url(#${ids.carpet})`} />}
            {k === MUD && <rect x={x} y={y} width={s} height={s} fill={`url(#${ids.mud})`} />}
          </g>
        );
      })}
      {stroke &&
        grid.cells.map((_, i) => {
          const col = stroke(i);
          if (!col) return null;
          const { r, c } = rc(grid, i);
          return (
            <rect
              key={`s${i}`}
              x={geom.x0 + c * s + 1.5}
              y={geom.y0 + r * s + 1.5}
              width={s - 3}
              height={s - 3}
              fill="none"
              stroke={col}
              strokeWidth={1.8}
            />
          );
        })}
      <rect x={geom.x0} y={geom.y0} width={geom.cols * s} height={geom.rows * s} fill="none" stroke={C.lineStrong} strokeWidth={1.2} />
    </g>
  );
}

/**
 * Painting cells with a pointer. The first cell touched decides the stroke: with `brush` null,
 * tapping a wall erases and tapping floor builds a wall; otherwise every cell becomes `brush`.
 */
export function usePaint(
  svg: RefObject<SVGSVGElement | null>,
  geom: Geom,
  grid: Grid,
  setGrid: (g: Grid) => void,
  protect: number[],
  brush: Kind | null = null,
) {
  const mode = useRef<Kind | null>(null);
  const latest = useRef(grid);
  latest.current = grid;
  return useSvgDrag(
    svg,
    (p) => {
      const i = cellAt(geom, p);
      if (i < 0 || protect.includes(i)) return;
      const g = latest.current;
      if (mode.current === null) mode.current = brush ?? (g.cells[i] === WALL ? FLOOR : WALL);
      if (g.cells[i] === mode.current) return;
      const cells = g.cells.slice();
      cells[i] = mode.current;
      const next = { ...g, cells };
      latest.current = next;
      setGrid(next);
    },
    () => {
      mode.current = null;
    },
  );
}

/** Drag a marker (start or goal) to any free cell that isn't `other`. */
export function useMarkerDrag(
  svg: RefObject<SVGSVGElement | null>,
  geom: Geom,
  grid: Grid,
  other: number,
  set: (i: number) => void,
) {
  return useSvgDrag(svg, (p) => {
    const i = cellAt(geom, p);
    if (i < 0 || i === other || grid.cells[i] === WALL) return;
    set(i);
  });
}

/** The goal: a blue target. */
export function GoalMarker({ x, y, size, active }: { x: number; y: number; size: number; active?: boolean }) {
  const r = size * 0.36;
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={C.surface} stroke={C.a} strokeWidth={2.2} />
      <circle cx={x} cy={y} r={r * 0.55} fill="none" stroke={C.a} strokeWidth={1.8} />
      <circle cx={x} cy={y} r={active ? r * 0.3 : r * 0.22} fill={C.a} />
    </g>
  );
}

/** The start: the robot itself. */
export function StartMarker({ x, y, size }: { x: number; y: number; size: number }) {
  return <RobotGlyph x={x} y={y} theta={0} r={size * 0.26} />;
}

/** A transparent hit area around a marker so it is easy to grab on a phone. */
export function Grab({
  x,
  y,
  size,
  handlers,
  children,
}: {
  x: number;
  y: number;
  size: number;
  handlers: ReturnType<typeof useSvgDrag>["handlers"];
  children: ReactNode;
}) {
  return (
    <g {...handlers}>
      <circle cx={x} cy={y} r={Math.max(size * 0.6, 16)} fill="transparent" />
      {children}
    </g>
  );
}

/** Path through cell centres. */
export function PathLine({ points, color = C.signal, width = 3.2, dashed }: { points: { x: number; y: number }[]; color?: string; width?: number; dashed?: boolean }) {
  if (points.length < 2) return null;
  const d = points.map((p, k) => `${k ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  return (
    <g pointerEvents="none">
      {!dashed && <path d={d} fill="none" stroke={C.surface} strokeWidth={width + 3} strokeLinejoin="round" strokeLinecap="round" />}
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeDasharray={dashed ? "6 5" : undefined}
      />
    </g>
  );
}

/**
 * Replay clock for a search: `k` is how many expansions are shown. Step adds one, Run plays at
 * `rate` expansions per second (or jumps to the end with reduced motion).
 */
export function useReplay(total: number, rate: number, inView: boolean, startDone = false) {
  const [k, setK] = useState(startDone ? Infinity : 0);
  const [running, setRunning] = useState(false);
  const reduced = usePrefersReducedMotion();
  const acc = useRef(0);
  useAnimationFrame((dt) => {
    acc.current += dt * rate;
    const n = Math.floor(acc.current);
    if (n <= 0) return;
    acc.current -= n;
    setK((v) => {
      const next = Math.min(total, Math.min(v, total) + n);
      if (next >= total) setRunning(false);
      return next;
    });
  }, running && inView);
  return {
    k: Math.min(k, total),
    running,
    done: k >= total,
    step: () => {
      setRunning(false);
      setK((v) => Math.min(total, Math.min(v, total) + 1));
    },
    run: () => {
      if (k >= total) setK(0);
      else setK(Math.min(k, total));
      if (reduced) {
        setK(total);
        return;
      }
      acc.current = 0;
      setRunning(true);
    },
    pause: () => setRunning(false),
    reset: () => {
      setRunning(false);
      setK(0);
    },
    /** Show the finished search, whatever its length (also after the map changes). */
    finish: () => {
      setRunning(false);
      setK(Infinity);
    },
    setK,
  };
}
