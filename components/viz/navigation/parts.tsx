"use client";

import { RobotGlyph } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";

/** Drawing parts shared by this chapter's visuals. All coordinates are SVG units. */

/** The goal: a blue target. */
export function GoalTarget({ x, y, r = 9 }: { x: number; y: number; r?: number }) {
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r={r} fill={C.surface} stroke={C.a} strokeWidth={2.2} />
      <circle cx={x} cy={y} r={r * 0.55} fill="none" stroke={C.a} strokeWidth={1.8} />
      <circle cx={x} cy={y} r={r * 0.22} fill={C.a} />
    </g>
  );
}

/**
 * A round robot drawn to scale: its footprint (radius `rp` px, dashed) with the usual robot glyph
 * filling it. `hit` draws it in crimson.
 */
export function RobotDisc({ x, y, theta, rp, hit }: { x: number; y: number; theta: number; rp: number; hit?: boolean }) {
  const col = hit ? C.b : C.ink;
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r={rp} fill={mix(col, 0.06)} stroke={col} strokeWidth={1.2} strokeDasharray="3 3" />
      {rp >= 11 ? (
        <RobotGlyph x={x} y={y} theta={theta} r={rp - 5} color={col} />
      ) : (
        <>
          <line x1={x} y1={y} x2={x + Math.cos(theta) * rp} y2={y - Math.sin(theta) * rp} stroke={col} strokeWidth={1.8} strokeLinecap="round" />
          <circle cx={x} cy={y} r={2.2} fill={col} />
        </>
      )}
    </g>
  );
}

/** An SVG path string through points given in SVG units. */
export function polyline(pts: { x: number; y: number }[]) {
  return pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
}
