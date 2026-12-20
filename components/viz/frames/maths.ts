/**
 * Small 2D transform toolkit for the "frames" chapter visuals.
 * A transform is a 3×3 homogeneous matrix, stored row by row as [[a, b, tx], [c, d, ty], [0, 0, 1]].
 * World units are metres, angles radians, y up.
 */

import type { Vec } from "@/lib/sim";

export type M3 = [[number, number, number], [number, number, number], [number, number, number]];

/** The transform for a frame at (x, y), turned by theta: rotate first, then shift. */
export function makeT(x: number, y: number, theta: number): M3 {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [
    [c, -s, x],
    [s, c, y],
    [0, 0, 1],
  ];
}

export function mul(a: M3, b: M3): M3 {
  const out = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ] as M3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
  return out;
}

/** Inverse of a rigid transform: R^T and −R^T t. */
export function inv(m: M3): M3 {
  const [[a, b, tx], [c, d, ty]] = m;
  return [
    [a, c, -(a * tx + c * ty)],
    [b, d, -(b * tx + d * ty)],
    [0, 0, 1],
  ];
}

/** Apply a transform to a point (as (x, y, 1)). */
export function apply(m: M3, p: Vec): Vec {
  return { x: m[0][0] * p.x + m[0][1] * p.y + m[0][2], y: m[1][0] * p.x + m[1][1] * p.y + m[1][2] };
}

/** Rotate a point about the origin. */
export function rot(p: Vec, theta: number): Vec {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return { x: c * p.x - s * p.y, y: s * p.x + c * p.y };
}

/** Pose (x, y, theta) read straight off a transform. */
export function poseOf(m: M3) {
  return { x: m[0][2], y: m[1][2], theta: Math.atan2(m[1][0], m[0][0]) };
}

/** A number for display: fixed decimals, a real minus sign, and never "−0.00". */
export function fmt(v: number, digits = 2) {
  const s = v.toFixed(digits);
  if (Number(s) === 0) return (0).toFixed(digits);
  return s.startsWith("-") ? `\u2212${s.slice(1)}` : s;
}

/** A point as "(x, y)". */
export const fmtP = (p: Vec, digits = 2) => `(${fmt(p.x, digits)}, ${fmt(p.y, digits)})`;

/** Degrees for display, wrapped to (−180, 180]. */
export function fmtDeg(theta: number, digits = 0) {
  let d = (theta * 180) / Math.PI;
  d = ((((d + 180) % 360) + 360) % 360) - 180;
  if (Math.abs(d + 180) < 1e-9) d = 180;
  return `${fmt(d, digits)}°`;
}

/** Describe a point in a robot's frame in words: "1.2 m ahead, 0.4 m to the left". */
export function inWords(p: Vec) {
  const ax = Math.abs(p.x).toFixed(1);
  const ay = Math.abs(p.y).toFixed(1);
  const fb = p.x >= 0 ? "ahead" : "behind";
  const lr = p.y >= 0 ? "left" : "right";
  if (Math.abs(p.y) < 0.05) return `${ax} m straight ${fb}`;
  if (Math.abs(p.x) < 0.05) return `${ay} m to the ${lr}`;
  return `${ax} m ${fb}, ${ay} m ${lr}`;
}

/** SVG path for an arc of radius r (px) around (cx, cy) from world angle a0 to a1 (radians, y up). */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number) {
  const sweep = a1 > a0 ? 0 : 1;
  const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
  const x0 = cx + r * Math.cos(a0);
  const y0 = cy - r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1);
  const y1 = cy - r * Math.sin(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
