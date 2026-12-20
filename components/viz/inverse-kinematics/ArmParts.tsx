"use client";

/**
 * Drawing parts for planar arms, shared by this chapter's visuals. The arm is the robot, drawn
 * in ink with its hand as the orange dot (like the course mark); targets are blue; anything
 * the arm could do but isn't doing (the other solution, old poses) is a faint ghost.
 */

import { C, withAlpha } from "@/lib/palette";
import type { XY } from "./ik";

/**
 * Round an SVG coordinate to 0.1 px. Trig results can differ in the last digit between the
 * server and the browser, which would make React's hydration complain; rounding hides that.
 */
export const rnd = (v: number) => Math.round(v * 10) / 10;
export const rpt = (p: XY): XY => ({ x: rnd(p.x), y: rnd(p.y) });

/** SVG path for an arc of radius r around (cx, cy) from world angle a0 to a1 (radians, y up). */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number) {
  const sweep = a1 - a0;
  const x0 = cx + r * Math.cos(a0);
  const y0 = cy - r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1);
  const y1 = cy - r * Math.sin(a1);
  const large = Math.abs(sweep) > Math.PI ? 1 : 0;
  const dir = sweep > 0 ? 0 : 1; // SVG y is down, so counter-clockwise in the world is sweep-flag 0
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${large} ${dir} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}

/** The fixed mount under the shoulder, seen from above: a hatched disc. */
export function ArmBase({ x, y, hatchId, r = 15 }: { x: number; y: number; hatchId: string; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={C.surface2} />
      <circle cx={x} cy={y} r={r} fill={`url(#${hatchId})`} stroke={C.ink2} strokeWidth={1.5} />
    </g>
  );
}

/**
 * A chain of links through SVG points [shoulder, …, hand].
 * `solid` is the arm itself; `ghost` is another pose it could take.
 */
export function ArmChain({
  pts,
  variant = "solid",
  handColor,
  width,
}: {
  pts: XY[];
  variant?: "solid" | "ghost";
  handColor?: string;
  width?: number;
}) {
  const ghost = variant === "ghost";
  const ink = ghost ? C.ink3 : C.ink;
  const w = width ?? (ghost ? 4 : 6.5);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const hand = pts[pts.length - 1];
  return (
    <g opacity={ghost ? 0.5 : 1}>
      <path d={d} fill="none" stroke={ink} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
      {pts.slice(0, -1).map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={ghost ? 3.6 : 5.2} fill={C.surface} stroke={ink} strokeWidth={ghost ? 1.6 : 2.2} />
      ))}
      <circle
        cx={hand.x}
        cy={hand.y}
        r={ghost ? 4 : 6}
        fill={handColor ?? (ghost ? C.ink3 : C.signal)}
        stroke={C.surface}
        strokeWidth={ghost ? 1.2 : 2}
      />
    </g>
  );
}

/** A target the hand should reach: a blue ring with a crosshair. */
export function TargetMark({ x, y, active, color = C.a }: { x: number; y: number; active?: boolean; color?: string }) {
  const r = active ? 11 : 9.5;
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="none" stroke={color} strokeWidth={2.2} />
      <line x1={x - r - 5} x2={x - r + 4} y1={y} y2={y} stroke={color} strokeWidth={2} />
      <line x1={x + r - 4} x2={x + r + 5} y1={y} y2={y} stroke={color} strokeWidth={2} />
      <line x1={x} x2={x} y1={y - r - 5} y2={y - r + 4} stroke={color} strokeWidth={2} />
      <line x1={x} x2={x} y1={y + r - 4} y2={y + r + 5} stroke={color} strokeWidth={2} />
      <circle cx={x} cy={y} r={2.4} fill={color} />
    </g>
  );
}

/** The ring of reachable points between two radii, lightly shaded, with dashed edges. */
export function Workspace({ cx, cy, rIn, rOut, fill = withAlpha(C.ink, 0.055) }: { cx: number; cy: number; rIn: number; rOut: number; fill?: string }) {
  const circle = (r: number) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
  return (
    <g>
      <path d={circle(rOut) + (rIn > 0 ? " " + circle(rIn) : "")} fill={fill} fillRule="evenodd" />
      <circle cx={cx} cy={cy} r={rOut} fill="none" stroke={C.lineStrong} strokeWidth={1.4} strokeDasharray="5 5" />
      {rIn > 0 && <circle cx={cx} cy={cy} r={rIn} fill="none" stroke={C.lineStrong} strokeWidth={1.4} strokeDasharray="5 5" />}
    </g>
  );
}

/** Faint square grid, `step` px apart, across a W×H viewBox, aligned to an origin. */
export function Grid({ W, H, ox, oy, step }: { W: number; H: number; ox: number; oy: number; step: number }) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let x = ox - Math.floor(ox / step) * step; x <= W; x += step) xs.push(x);
  for (let y = oy - Math.floor(oy / step) * step; y <= H; y += step) ys.push(y);
  return (
    <g>
      {xs.map((x) => (
        <line key={`x${x}`} x1={x} x2={x} y1={0} y2={H} stroke={C.line} strokeWidth={1} />
      ))}
      {ys.map((y) => (
        <line key={`y${y}`} y1={y} y2={y} x1={0} x2={W} stroke={C.line} strokeWidth={1} />
      ))}
    </g>
  );
}
