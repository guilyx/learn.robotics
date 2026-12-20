"use client";

/**
 * Drawing parts for this chapter's arms, matching the kinematics chapters: ink links like a
 * kinematic diagram, open circles for joints, the hand as the orange dot, targets in blue.
 * Everything here takes SVG coordinates; angles are world angles (radians, counter-clockwise).
 */

import { C } from "@/lib/palette";
import { rnd, type XY } from "./arm";

/** A chain of links through SVG points [shoulder, …, hand]. `ghost` is a faint copy (old poses). */
export function ArmChain({
  pts,
  ghost,
  hand = true,
  width,
}: {
  pts: XY[];
  ghost?: boolean;
  hand?: boolean;
  width?: number;
}) {
  const ink = ghost ? C.ink3 : C.ink;
  const w = width ?? (ghost ? 3.5 : 7);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${rnd(p.x)} ${rnd(p.y)}`).join(" ");
  const last = pts[pts.length - 1];
  return (
    <g opacity={ghost ? 0.4 : 1}>
      <path d={d} fill="none" stroke={ink} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
      {!ghost && <path d={d} fill="none" stroke={C.surface2} strokeWidth={w - 4} strokeLinecap="round" strokeLinejoin="round" />}
      {pts.slice(0, hand ? -1 : pts.length).map((p, i) => (
        <g key={i}>
          <circle cx={rnd(p.x)} cy={rnd(p.y)} r={ghost ? 3.2 : 6} fill={C.surface} stroke={ink} strokeWidth={ghost ? 1.4 : 2.2} />
          {!ghost && <circle cx={rnd(p.x)} cy={rnd(p.y)} r={2} fill={ink} />}
        </g>
      ))}
      {hand && (
        <circle cx={rnd(last.x)} cy={rnd(last.y)} r={ghost ? 3.4 : 6.5} fill={ghost ? C.ink3 : C.signal} stroke={C.surface} strokeWidth={ghost ? 1 : 2} />
      )}
    </g>
  );
}

/** Seen from above: the fixed mount under the shoulder, a hatched disc. */
export function TopBase({ x, y, hatchId, r = 15 }: { x: number; y: number; hatchId: string; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={C.surface2} />
      <circle cx={x} cy={y} r={r} fill={`url(#${hatchId})`} stroke={C.ink2} strokeWidth={1.5} />
    </g>
  );
}

/** Seen from the side: a pedestal from the floor (y = floorY) up to the shoulder at (x, y). */
export function Pedestal({ x, y, floorY, hatchId, w = 26 }: { x: number; y: number; floorY: number; hatchId: string; w?: number }) {
  return (
    <g>
      <rect x={x - w / 2} y={y} width={w} height={floorY - y} fill={C.surface2} stroke={C.ink2} strokeWidth={1.5} />
      <rect x={x - w / 2} y={y} width={w} height={floorY - y} fill={`url(#${hatchId})`} />
    </g>
  );
}

/** A target the hand should reach: a blue ring with a crosshair. */
export function TargetMark({ x, y, color = C.a, r = 9.5 }: { x: number; y: number; color?: string; r?: number }) {
  return (
    <g>
      <circle cx={rnd(x)} cy={rnd(y)} r={r} fill="none" stroke={color} strokeWidth={2.2} />
      <line x1={rnd(x - r - 5)} x2={rnd(x - r + 4)} y1={rnd(y)} y2={rnd(y)} stroke={color} strokeWidth={2} />
      <line x1={rnd(x + r - 4)} x2={rnd(x + r + 5)} y1={rnd(y)} y2={rnd(y)} stroke={color} strokeWidth={2} />
      <line x1={rnd(x)} x2={rnd(x)} y1={rnd(y - r - 5)} y2={rnd(y - r + 4)} stroke={color} strokeWidth={2} />
      <line x1={rnd(x)} x2={rnd(x)} y1={rnd(y + r - 4)} y2={rnd(y + r + 5)} stroke={color} strokeWidth={2} />
      <circle cx={rnd(x)} cy={rnd(y)} r={2.2} fill={color} />
    </g>
  );
}

/**
 * A parallel-jaw gripper seen from the side, pointing straight down, its tool point (between the
 * fingertips) at (x, y). `open` is the gap between the fingers in SVG units.
 */
export function DownGripper({
  x,
  y,
  open,
  finger = 26,
  color = C.ink,
}: {
  x: number;
  y: number;
  open: number;
  finger?: number;
  color?: string;
}) {
  const half = open / 2;
  const top = y - finger;
  return (
    <g stroke={color} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <line x1={rnd(x)} y1={rnd(top - 14)} x2={rnd(x)} y2={rnd(top)} strokeWidth={5} />
      <line x1={rnd(x - half - 5)} y1={rnd(top)} x2={rnd(x + half + 5)} y2={rnd(top)} strokeWidth={4} />
      <line x1={rnd(x - half - 3)} y1={rnd(top)} x2={rnd(x - half - 3)} y2={rnd(y + 2)} strokeWidth={5} />
      <line x1={rnd(x + half + 3)} y1={rnd(top)} x2={rnd(x + half + 3)} y2={rnd(y + 2)} strokeWidth={5} />
    </g>
  );
}

/** A small downward weight arrow with its label, for masses in a vertical plane. */
export function Weight({ x, y, len, label, color = C.ink3 }: { x: number; y: number; len: number; label?: string; color?: string }) {
  const L = Math.max(10, len);
  return (
    <g>
      <line x1={rnd(x)} y1={rnd(y)} x2={rnd(x)} y2={rnd(y + L - 6)} stroke={color} strokeWidth={2} />
      <path d={`M${rnd(x)} ${rnd(y + L)} L${rnd(x - 4.5)} ${rnd(y + L - 8)} L${rnd(x + 4.5)} ${rnd(y + L - 8)} Z`} fill={color} />
      {label && (
        <text x={rnd(x + 7)} y={rnd(y + L - 2)} fontSize={11} fill={color} fontFamily="var(--font-geist-mono), monospace">
          {label}
        </text>
      )}
    </g>
  );
}
