"use client";

/**
 * Robotics drawing parts for SVG visuals. Every chapter draws robots, frames, arrows and
 * obstacles the same way, so a learner never has to re-learn the picture.
 *
 * Conventions (see docs/CONTENT_GUIDE.md):
 * - World coordinates are metres with y pointing up. Pass scales from scaleLinear: the y scale
 *   should map a larger world y to a smaller SVG y (range [bottom, top]).
 * - Angles are radians, counter-clockwise from +x, in the world. The helpers flip them for SVG.
 * - The real robot / ground truth is drawn in ink. The robot's own estimate, plan or command is
 *   signal orange. Measurements are blue (C.a). Obstacles are hatched.
 */

import { useId, type ReactNode } from "react";
import { C } from "@/lib/palette";
import type { Scale } from "./index";

type XY = { x: number; y: number };

/** Arrowhead marker + hatch pattern. Render once inside each <svg>, then use the ids it returns via props. */
export function useSvgIds() {
  const id = useId().replace(/:/g, "");
  return { arrow: (color: string) => `arrow-${id}-${color.replace(/[^\w]/g, "")}`, hatch: `hatch-${id}` };
}

/** A straight arrow between two SVG points, with a solid head. */
export function Arrow({
  from,
  to,
  color = C.ink,
  width = 2,
  head = 8,
  dashed,
  opacity,
}: {
  from: XY;
  to: XY;
  color?: string;
  width?: number;
  head?: number;
  dashed?: boolean;
  opacity?: number;
}) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const ux = dx / len;
  const uy = dy / len;
  const h = Math.min(head, len * 0.6);
  const bx = to.x - ux * h;
  const by = to.y - uy * h;
  const w = h * 0.5;
  return (
    <g opacity={opacity}>
      <line
        x1={from.x}
        y1={from.y}
        x2={bx + ux * 0.5}
        y2={by + uy * 0.5}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={dashed ? "5 5" : undefined}
      />
      <path d={`M${to.x} ${to.y} L${bx - uy * w} ${by + ux * w} L${bx + uy * w} ${by - ux * w} Z`} fill={color} />
    </g>
  );
}

/**
 * A wheeled robot seen from above: a disc with a heading tick.
 * `variant="truth"` (ink outline) is the real robot; `"estimate"` (orange ring) is where it thinks it is;
 * `"ghost"` is a faint copy (old poses, alternatives).
 */
export function RobotGlyph({
  x,
  y,
  theta,
  r = 14,
  variant = "truth",
  color,
  label,
}: {
  /** SVG coordinates of the centre. */
  x: number;
  y: number;
  /** World heading in radians (counter-clockwise from +x). */
  theta: number;
  /** Radius in SVG units. */
  r?: number;
  variant?: "truth" | "estimate" | "ghost";
  color?: string;
  label?: ReactNode;
}) {
  const c = color ?? (variant === "estimate" ? C.signal : variant === "ghost" ? C.ink3 : C.ink);
  const hx = x + Math.cos(theta) * r;
  const hy = y - Math.sin(theta) * r;
  if (variant === "estimate")
    return (
      <g>
        <circle cx={x} cy={y} r={r + 5} fill="none" stroke={c} strokeWidth={2.2} />
        <line x1={x + Math.cos(theta) * (r + 5)} y1={y - Math.sin(theta) * (r + 5)} x2={x + Math.cos(theta) * (r + 13)} y2={y - Math.sin(theta) * (r + 13)} stroke={c} strokeWidth={2.4} strokeLinecap="round" />
        {label}
      </g>
    );
  // Two wheels as small rounded bars just outside the body, on the left and right.
  const c0 = Math.cos(theta);
  const s0 = Math.sin(theta);
  const wheel = (side: 1 | -1) => {
    const off = r + 2.2;
    const cx = x - side * s0 * off;
    const cy = y - side * c0 * off;
    const half = r * 0.5;
    return (
      <line
        x1={cx - c0 * half}
        y1={cy + s0 * half}
        x2={cx + c0 * half}
        y2={cy - s0 * half}
        stroke={c}
        strokeWidth={Math.max(3, r * 0.3)}
        strokeLinecap="round"
      />
    );
  };
  return (
    <g opacity={variant === "ghost" ? 0.45 : 1}>
      {wheel(1)}
      {wheel(-1)}
      <circle cx={x} cy={y} r={r} fill={C.surface} stroke={c} strokeWidth={2.2} />
      <line x1={x} y1={y} x2={hx} y2={hy} stroke={c} strokeWidth={2.2} strokeLinecap="round" />
      <circle cx={x} cy={y} r={Math.max(1.8, r * 0.16)} fill={c} />
      {label}
    </g>
  );
}

/** A coordinate frame: x (red) and y (green) arrows at an origin, labelled, like RViz. */
export function FrameAxes({
  x,
  y,
  theta = 0,
  length = 36,
  label,
  labels = ["x", "y"],
  width = 2.2,
  muted,
}: {
  x: number;
  y: number;
  /** World rotation of the frame in radians. */
  theta?: number;
  length?: number;
  label?: string;
  labels?: [string, string];
  width?: number;
  /** Draw in grey (an inactive or reference frame). */
  muted?: boolean;
}) {
  const cx = muted ? C.ink3 : C.axisX;
  const cy = muted ? C.ink3 : C.axisY;
  const xa = { x: x + Math.cos(theta) * length, y: y - Math.sin(theta) * length };
  const ya = { x: x - Math.sin(theta) * length, y: y - Math.cos(theta) * length };
  const lx = { x: x + Math.cos(theta) * (length + 10), y: y - Math.sin(theta) * (length + 10) };
  const ly = { x: x - Math.sin(theta) * (length + 10), y: y - Math.cos(theta) * (length + 10) };
  return (
    <g>
      <Arrow from={{ x, y }} to={xa} color={cx} width={width} head={7} />
      <Arrow from={{ x, y }} to={ya} color={cy} width={width} head={7} />
      <circle cx={x} cy={y} r={3.2} fill={C.ink} />
      <text x={lx.x} y={lx.y + 4} textAnchor="middle" fontSize={12} fontFamily="var(--font-geist-mono), monospace" fill={cx}>
        {labels[0]}
      </text>
      <text x={ly.x} y={ly.y + 4} textAnchor="middle" fontSize={12} fontFamily="var(--font-geist-mono), monospace" fill={cy}>
        {labels[1]}
      </text>
      {label && (
        <text x={x - 8} y={y + 16} textAnchor="end" fontSize={12} fontWeight={600} fill={muted ? C.ink3 : C.ink}>
          {label}
        </text>
      )}
    </g>
  );
}

/** Put once inside an <svg> before any <Obstacle> that uses it. */
export function HatchDefs({ id, color = C.ink3 }: { id: string; color?: string }) {
  return (
    <defs>
      <pattern id={id} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1={0} y1={0} x2={0} y2={7} stroke={color} strokeWidth={1.1} opacity={0.55} />
      </pattern>
    </defs>
  );
}

/** A solid obstacle, hatched like a section on an engineering drawing. Coordinates in SVG units. */
export function Obstacle({
  x,
  y,
  width,
  height,
  hatchId,
  rx = 0,
  stroke = C.ink2,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  hatchId: string;
  rx?: number;
  stroke?: string;
}) {
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} rx={rx} fill={C.surface2} />
      <rect x={x} y={y} width={width} height={height} rx={rx} fill={`url(#${hatchId})`} stroke={stroke} strokeWidth={1.5} />
    </g>
  );
}

/** Convert a world rectangle (metres, y up) to SVG rect props using two scales. */
export function worldRect(r: { x0: number; y0: number; x1: number; y1: number }, sx: Scale, sy: Scale) {
  const x = Math.min(sx(r.x0), sx(r.x1));
  const y = Math.min(sy(r.y0), sy(r.y1));
  return { x, y, width: Math.abs(sx(r.x1) - sx(r.x0)), height: Math.abs(sy(r.y1) - sy(r.y0)) };
}

/** A small text label with a paper halo so it stays readable over lines. */
export function Label({
  x,
  y,
  children,
  color = C.ink2,
  anchor = "middle",
  size = 12,
  weight = 500,
  mono,
}: {
  x: number;
  y: number;
  children: ReactNode;
  color?: string;
  anchor?: "start" | "middle" | "end";
  size?: number;
  weight?: number;
  mono?: boolean;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontSize={size}
      fontWeight={weight}
      fill={color}
      stroke={C.surface}
      strokeWidth={4}
      paintOrder="stroke"
      strokeLinejoin="round"
      fontFamily={mono ? "var(--font-geist-mono), monospace" : undefined}
    >
      {children}
    </text>
  );
}
