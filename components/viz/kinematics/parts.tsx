"use client";

/**
 * Drawing parts for arms, shared by this chapter's visuals so every arm looks the same:
 * ink links like a kinematic diagram, open circles for revolute joints, sleeves for prismatic
 * joints, a hatched fixed base, and the hand as the orange dot (as in the course logo).
 * All coordinates here are SVG units; angles are world angles (radians, counter-clockwise).
 */

import { C } from "@/lib/palette";
import { Label } from "@/components/viz/kit";

type P = { x: number; y: number };

/** A rigid link: an outlined capsule from a to b. `ghost` draws a dashed outline (another possible pose). */
export function ArmLink({ a, b, width = 12, ghost }: { a: P; b: P; width?: number; ghost?: boolean }) {
  if (ghost)
    return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={C.ink3} strokeWidth={3} strokeLinecap="round" strokeDasharray="7 6" />;
  return (
    <g>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={C.ink} strokeWidth={width} strokeLinecap="round" />
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={C.surface2} strokeWidth={width - 4.4} strokeLinecap="round" />
    </g>
  );
}

/** A revolute joint: an open circle with a pin. */
export function RevoluteJoint({ x, y, r = 8, ghost }: { x: number; y: number; r?: number; ghost?: boolean }) {
  const ink = ghost ? C.ink3 : C.ink;
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={C.surface} stroke={ink} strokeWidth={2.2} />
      <circle cx={x} cy={y} r={2.4} fill={ink} />
    </g>
  );
}

/** A fixed joint: a small solid block (welded, it can't move). */
export function FixedJoint({ x, y, angle = 0 }: { x: number; y: number; angle?: number }) {
  return (
    <rect
      x={x - 7}
      y={y - 7}
      width={14}
      height={14}
      rx={2}
      fill={C.ink}
      transform={`rotate(${(-angle * 180) / Math.PI} ${x} ${y})`}
    />
  );
}

/**
 * A prismatic joint: a sleeve starting at `a` pointing along `angle`, with a rod sliding out of it to `tip`.
 * `sleeve` is the sleeve's length in SVG units.
 */
export function PrismaticLink({ a, tip, angle, sleeve, width = 12 }: { a: P; tip: P; angle: number; sleeve: number; width?: number }) {
  const ux = Math.cos(angle);
  const uy = -Math.sin(angle);
  const s = { x: a.x + ux * sleeve, y: a.y + uy * sleeve };
  const r0 = { x: a.x + ux * sleeve * 0.35, y: a.y + uy * sleeve * 0.35 };
  const deg = (-angle * 180) / Math.PI;
  return (
    <g>
      {/* the rod */}
      <line x1={r0.x} y1={r0.y} x2={tip.x} y2={tip.y} stroke={C.ink} strokeWidth={width - 4} strokeLinecap="round" />
      <line x1={r0.x} y1={r0.y} x2={tip.x} y2={tip.y} stroke={C.surface2} strokeWidth={width - 8.4} strokeLinecap="round" />
      {/* the sleeve it slides in */}
      <rect
        x={a.x}
        y={a.y - (width + 8) / 2}
        width={Math.hypot(s.x - a.x, s.y - a.y)}
        height={width + 8}
        rx={3}
        fill={C.surface3}
        stroke={C.ink}
        strokeWidth={2.2}
        transform={`rotate(${deg} ${a.x} ${a.y})`}
      />
    </g>
  );
}

/** The fixed base: a small triangle on a hatched ground, under the first joint at (x, y). */
export function ArmBase({ x, y, hatchId }: { x: number; y: number; hatchId: string }) {
  const h = 20;
  return (
    <g>
      <path d={`M${x} ${y} L${x - 14} ${y + h} L${x + 14} ${y + h} Z`} fill={C.surface2} stroke={C.ink} strokeWidth={2} strokeLinejoin="round" />
      <rect x={x - 26} y={y + h} width={52} height={9} fill={`url(#${hatchId})`} />
      <line x1={x - 26} x2={x + 26} y1={y + h} y2={y + h} stroke={C.ink} strokeWidth={2} />
    </g>
  );
}

/** The hand (end effector): the orange dot. */
export function Hand({ x, y, r = 6.5, color = C.signal }: { x: number; y: number; r?: number; color?: string }) {
  return <circle cx={x} cy={y} r={r} fill={color} stroke={C.surface} strokeWidth={2} />;
}

/**
 * A two-finger gripper drawn around its tool point (x, y), pointing along `angle`.
 * The tool point (where the fingers close) is the hand position.
 */
export function Gripper({
  x,
  y,
  angle,
  color = C.ink,
  dashed,
  scale = 1,
}: {
  x: number;
  y: number;
  angle: number;
  color?: string;
  dashed?: boolean;
  scale?: number;
}) {
  const ux = Math.cos(angle);
  const uy = -Math.sin(angle);
  const nx = -uy;
  const ny = ux;
  const back = 10 * scale; // crossbar this far behind the tool point
  const fwd = 9 * scale; // fingertips this far in front
  const half = 11 * scale;
  const cb = { x: x - ux * back, y: y - uy * back };
  const p = (along: number, side: number) => `${(x + ux * along + nx * side).toFixed(1)} ${(y + uy * along + ny * side).toFixed(1)}`;
  return (
    <g fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed ? "3 3" : undefined}>
      <line x1={cb.x - ux * 8 * scale} y1={cb.y - uy * 8 * scale} x2={cb.x} y2={cb.y} />
      <path d={`M${p(fwd, half)} L${p(-back, half)} L${p(-back, -half)} L${p(fwd, -half)}`} />
    </g>
  );
}

/**
 * An angle arc at (cx, cy) from world angle a0 to a1 (radians), radius r, with an optional label.
 * Used for joint angles: θ1 from the x axis, θ2 from the line of the previous link.
 */
export function AngleArc({
  cx,
  cy,
  a0,
  a1,
  r,
  color = C.signal,
  label,
  labelR,
}: {
  cx: number;
  cy: number;
  a0: number;
  a1: number;
  r: number;
  color?: string;
  label?: string;
  labelR?: number;
}) {
  const d = a1 - a0;
  if (Math.abs(d) < 0.02) return null;
  const sx = cx + r * Math.cos(a0);
  const sy = cy - r * Math.sin(a0);
  const ex = cx + r * Math.cos(a1);
  const ey = cy - r * Math.sin(a1);
  const large = Math.abs(d) > Math.PI ? 1 : 0;
  const sweep = d > 0 ? 0 : 1;
  const mid = a0 + d / 2;
  const lr = labelR ?? r + 13;
  // a small arrowhead at the end of the arc, pointing along the direction of rotation
  const tang = a1 + (d > 0 ? Math.PI / 2 : -Math.PI / 2);
  const tx = Math.cos(tang);
  const ty = -Math.sin(tang);
  const nx = Math.cos(a1);
  const ny = -Math.sin(a1);
  const head = Math.min(6, Math.abs(d) * r * 0.5);
  return (
    <g>
      <path d={`M${sx} ${sy} A${r} ${r} 0 ${large} ${sweep} ${ex} ${ey}`} fill="none" stroke={color} strokeWidth={1.8} />
      {head > 2 && (
        <path
          d={`M${ex} ${ey} L${ex - tx * head + nx * head * 0.5} ${ey - ty * head + ny * head * 0.5} L${ex - tx * head - nx * head * 0.5} ${ey - ty * head - ny * head * 0.5} Z`}
          fill={color}
        />
      )}
      {label && Math.abs(d) > 0.2 && (
        <Label x={cx + lr * Math.cos(mid)} y={cy - lr * Math.sin(mid) + 4} color={color} weight={600} size={13}>
          {label}
        </Label>
      )}
    </g>
  );
}

/** A big invisible circle that makes a small handle easy to grab with a finger. */
export function GrabZone({ x, y, r = 18 }: { x: number; y: number; r?: number }) {
  return <circle cx={x} cy={y} r={r} fill="transparent" />;
}
