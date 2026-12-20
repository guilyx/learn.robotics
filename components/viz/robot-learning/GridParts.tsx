"use client";

import { Arrow, Obstacle } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { ACTIONS, COLS, ROWS, type Cell, type RC } from "./gridworld";

/**
 * Drawing parts for the warehouse gridworld: cell geometry, the charger, pits, shelves and
 * policy arrows. Every grid visual in this chapter draws the floor the same way.
 */

export const CELL = 68;
export const GX = (560 - COLS * CELL) / 2;
export const GY = 12;
export const GRID_W = COLS * CELL;
export const GRID_H = ROWS * CELL;

export const cellX = (c: number) => GX + c * CELL;
export const cellY = (r: number) => GY + r * CELL;
export const centre = (s: RC) => ({ x: cellX(s.c) + CELL / 2, y: cellY(s.r) + CELL / 2 });

/** A small lightning bolt: the charger. */
export function Charger({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  const s = size;
  return (
    <path
      d={`M${x + 3 * s} ${y - 14 * s} L${x - 7 * s} ${y + 2 * s} L${x - 1 * s} ${y + 2 * s} L${x - 4 * s} ${y + 14 * s} L${x + 7 * s} ${y - 3 * s} L${x + 1 * s} ${y - 3 * s} Z`}
      fill={C.a}
      stroke={C.surface}
      strokeWidth={1.2}
      strokeLinejoin="round"
    />
  );
}

/** Background of one cell: floor, shelf (hatched), pit (a crimson hole) or charger (blue). */
export function CellBase({ cell, r, c, hatchId, fill }: { cell: Cell; r: number; c: number; hatchId: string; fill?: string }) {
  const x = cellX(c);
  const y = cellY(r);
  if (cell === "shelf") return <Obstacle x={x + 3} y={y + 3} width={CELL - 6} height={CELL - 6} hatchId={hatchId} rx={4} />;
  if (cell === "pit")
    return (
      <g>
        <rect x={x} y={y} width={CELL} height={CELL} fill={mix(C.b, 0.1)} shapeRendering="crispEdges" />
        <rect x={x + 9} y={y + 9} width={CELL - 18} height={CELL - 18} rx={8} fill={mix(C.b, 0.3)} stroke={C.b} strokeWidth={1.5} />
      </g>
    );
  if (cell === "goal")
    return (
      <g>
        <rect x={x} y={y} width={CELL} height={CELL} fill={mix(C.a, 0.14)} shapeRendering="crispEdges" />
        <rect x={x + 6} y={y + 6} width={CELL - 12} height={CELL - 12} rx={8} fill="none" stroke={C.a} strokeWidth={1.5} />
      </g>
    );
  return <rect x={x} y={y} width={CELL} height={CELL} fill={fill ?? C.surface} shapeRendering="crispEdges" />;
}

/** Grid lines and the outer border, drawn over the cell fills. */
export function GridLines() {
  return (
    <g pointerEvents="none">
      {Array.from({ length: COLS + 1 }, (_, i) => (
        <line key={`v${i}`} x1={cellX(i)} x2={cellX(i)} y1={GY} y2={GY + GRID_H} stroke={C.line} />
      ))}
      {Array.from({ length: ROWS + 1 }, (_, i) => (
        <line key={`h${i}`} y1={cellY(i)} y2={cellY(i)} x1={GX} x2={GX + GRID_W} stroke={C.line} />
      ))}
      <rect x={GX} y={GY} width={GRID_W} height={GRID_H} fill="none" stroke={C.lineStrong} strokeWidth={1.5} />
    </g>
  );
}

/** A policy arrow in a cell, pointing along action a. */
export function PolicyArrow({ s, a, len = 22, color = C.signal, dy = 0, width = 2.6 }: { s: RC; a: number; len?: number; color?: string; dy?: number; width?: number }) {
  const p = centre(s);
  const ax = ACTIONS[a].dc;
  const ay = ACTIONS[a].dr;
  return (
    <Arrow
      from={{ x: p.x - (ax * len) / 2, y: p.y + dy - (ay * len) / 2 }}
      to={{ x: p.x + (ax * len) / 2, y: p.y + dy + (ay * len) / 2 }}
      color={color}
      width={width}
      head={9}
    />
  );
}
