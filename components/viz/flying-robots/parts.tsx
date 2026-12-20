"use client";

/**
 * Drawing parts shared by the flying-robots visuals. All take SVG coordinates and world
 * angles (radians, counter-clockwise), like the kit's robotics parts.
 */

import { C } from "@/lib/palette";

const deg = (r: number) => (r * 180) / Math.PI;

/**
 * A quadrotor seen from the front (or behind): two rotors on an arm, a body and landing legs.
 * `variant="command"` draws an orange dashed outline (the tilt the controller is asking for).
 */
export function QuadSide({
  x,
  y,
  phi,
  span = 28,
  variant = "truth",
  color,
}: {
  x: number;
  y: number;
  phi: number;
  /** Half the distance between the two rotors, in SVG units. */
  span?: number;
  variant?: "truth" | "command" | "ghost";
  color?: string;
}) {
  const c = color ?? (variant === "command" ? C.signal : variant === "ghost" ? C.ink3 : C.ink);
  const dash = variant === "command" ? "4 3" : undefined;
  const s = span;
  const fill = variant === "truth" ? C.surface : "none";
  return (
    <g transform={`translate(${x} ${y}) rotate(${-deg(phi)})`} opacity={variant === "ghost" ? 0.4 : 1}>
      <line x1={-s} y1={0} x2={s} y2={0} stroke={c} strokeWidth={3} strokeLinecap="round" strokeDasharray={dash} />
      {[-1, 1].map((side) => (
        <g key={side}>
          <line x1={side * s} y1={0} x2={side * s} y2={-7} stroke={c} strokeWidth={2.4} strokeDasharray={dash} />
          <ellipse cx={side * s} cy={-8.5} rx={s * 0.46} ry={2.4} fill={fill} stroke={c} strokeWidth={1.8} strokeDasharray={dash} />
          {variant === "truth" && (
            <line x1={side * 6} y1={6} x2={side * 11} y2={14} stroke={c} strokeWidth={2} strokeLinecap="round" />
          )}
        </g>
      ))}
      <rect x={-10} y={-6} width={20} height={12} rx={3.5} fill={fill} stroke={c} strokeWidth={2.2} strokeDasharray={dash} />
    </g>
  );
}

/** A circular arc with an arrowhead at its end. Angles in SVG degrees (clockwise from +x on screen). */
export function ArcArrow({
  cx,
  cy,
  r,
  from,
  to,
  color = C.ink3,
  width = 2,
  head = 7,
}: {
  cx: number;
  cy: number;
  r: number;
  from: number;
  to: number;
  color?: string;
  width?: number;
  head?: number;
}) {
  const a0 = (from * Math.PI) / 180;
  const a1 = (to * Math.PI) / 180;
  const p = (a: number) => ({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  const s = p(a0);
  const e = p(a1);
  const sweep = to > from ? 1 : 0;
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  // tangent direction at the end (direction of travel)
  const dir = sweep ? 1 : -1;
  const tx = -Math.sin(a1) * dir;
  const ty = Math.cos(a1) * dir;
  const nx = -ty;
  const ny = tx;
  const tip = { x: e.x + tx * head * 0.6, y: e.y + ty * head * 0.6 };
  const b1 = { x: e.x - tx * head * 0.4 + nx * head * 0.5, y: e.y - ty * head * 0.4 + ny * head * 0.5 };
  const b2 = { x: e.x - tx * head * 0.4 - nx * head * 0.5, y: e.y - ty * head * 0.4 - ny * head * 0.5 };
  return (
    <g>
      <path d={`M${s.x} ${s.y} A${r} ${r} 0 ${large} ${sweep} ${e.x} ${e.y}`} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" />
      <path d={`M${tip.x} ${tip.y} L${b1.x} ${b1.y} L${b2.x} ${b2.y} Z`} fill={color} />
    </g>
  );
}

/** A wing section (a cambered aerofoil), leading edge at the left, chord `len`, nose-up angle in radians (air from the left). */
export function Aerofoil({
  x,
  y,
  len,
  angle,
  facing = "left",
  color = C.ink,
  fill = C.surface,
}: {
  /** Which way the leading edge points: "left" (air comes from the left) or "right" (flying to the right). */
  facing?: "left" | "right";
  /** SVG point at a quarter of the chord (where lift acts). */
  x: number;
  y: number;
  len: number;
  angle: number;
  color?: string;
  fill?: string;
}) {
  // NACA-ish thickness and camber, sampled along the chord
  const pts = 28;
  const upper: string[] = [];
  const lower: string[] = [];
  for (let i = 0; i <= pts; i++) {
    const u = i / pts;
    const t = 0.12 * 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
    const camber = u < 0.4 ? (0.04 / 0.16) * (0.8 * u - u * u) : (0.04 / 0.36) * (0.2 + 0.8 * u - u * u);
    const px = (u - 0.25) * len;
    upper.push(`${px.toFixed(2)} ${(-(camber + t) * len).toFixed(2)}`);
    lower.push(`${px.toFixed(2)} ${(-(camber - t) * len).toFixed(2)}`);
  }
  const d = `M${upper.join(" L")} L${lower.reverse().join(" L")} Z`;
  return (
    <g transform={`translate(${x} ${y})${facing === "right" ? " scale(-1 1)" : ""} rotate(${deg(angle)})`}>
      <path d={d} fill={fill} stroke={color} strokeWidth={2} strokeLinejoin="round" />
    </g>
  );
}

/** A small plane seen from above, nose along `heading` (world radians). */
export function PlaneTop({ x, y, heading, size = 16, color = C.ink }: { x: number; y: number; heading: number; size?: number; color?: string }) {
  const s = size;
  return (
    <g transform={`translate(${x} ${y}) rotate(${-deg(heading)})`}>
      {/* fuselage along +x */}
      <path d={`M${s} 0 L${-s * 0.9} ${-s * 0.1} L${-s * 0.9} ${s * 0.1} Z`} fill={color} />
      {/* wing */}
      <path d={`M${s * 0.25} 0 L${-s * 0.1} ${-s} L${-s * 0.3} ${-s} L${-s * 0.15} 0 L${-s * 0.3} ${s} L${-s * 0.1} ${s} Z`} fill={color} />
      {/* tail */}
      <path d={`M${-s * 0.65} 0 L${-s * 0.85} ${-s * 0.38} L${-s * 0.95} ${-s * 0.38} L${-s * 0.88} 0 L${-s * 0.95} ${s * 0.38} L${-s * 0.85} ${s * 0.38} Z`} fill={color} />
    </g>
  );
}

/** A plane seen from behind, banked by `bank` (radians, positive = right wing down). */
export function PlaneRear({ x, y, bank, span = 70, color = C.ink }: { x: number; y: number; bank: number; span?: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${deg(bank)})`}>
      <line x1={-span} y1={0} x2={span} y2={0} stroke={color} strokeWidth={4} strokeLinecap="round" />
      <line x1={-span * 0.3} y1={-14} x2={span * 0.3} y2={-14} stroke={color} strokeWidth={2.5} strokeLinecap="round" />
      <line x1={0} y1={-6} x2={0} y2={-30} stroke={color} strokeWidth={3} strokeLinecap="round" />
      <circle cx={0} cy={0} r={8} fill={C.surface} stroke={color} strokeWidth={2.5} />
    </g>
  );
}
