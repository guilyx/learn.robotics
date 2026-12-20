"use client";

/**
 * Drawing parts shared by this chapter's visuals, so every car and wheel looks the same.
 * Coordinates are SVG units unless a prop says otherwise. Body frames: x forward, y left;
 * a body angle θ (world, counter-clockwise) becomes an SVG rotation of −θ.
 */

import { C, mix } from "@/lib/palette";
import { Label } from "@/components/viz/kit";
import { CAR, deg, type Pose } from "./rolling";

export type WheelKind = "fixed" | "omni" | "mecanum" | "track" | "castor";

/**
 * One wheel seen from above, centred on (cx, cy) in a body-aligned group (x forward = +SVG x).
 * `angle` turns it (radians, counter-clockwise, like steering). Omni wheels show rollers
 * across the rim; mecanum wheels show the top rollers at 45° (`s` picks which diagonal).
 */
export function Wheel({
  cx,
  cy,
  len,
  wid,
  angle = 0,
  kind = "fixed",
  s = 1,
  color = C.ink,
  fill = C.surface3,
}: {
  cx: number;
  cy: number;
  len: number;
  wid: number;
  angle?: number;
  kind?: WheelKind;
  s?: number;
  color?: string;
  fill?: string;
}) {
  const x0 = -len / 2;
  const y0 = -wid / 2;
  const stripes: string[] = [];
  if (kind === "omni" || kind === "track") {
    const n = kind === "track" ? Math.max(4, Math.round(len / 7)) : 5;
    for (let i = 1; i < n; i++) {
      const x = x0 + (len * i) / n;
      stripes.push(`M${x.toFixed(1)} ${y0 + 1.5} L${x.toFixed(1)} ${-y0 - 1.5}`);
    }
  }
  if (kind === "mecanum") {
    // Top rollers, seen from above. Body direction (1, −s) is (1, s) in SVG units (y down).
    const step = wid * 0.9;
    for (let x = x0 - wid; x < len / 2 + wid; x += step) {
      const a = { x, y: y0 };
      const b = { x: x + wid * s, y: -y0 };
      // clip to the wheel rectangle
      const clipX = (v: number) => Math.max(x0 + 1.2, Math.min(len / 2 - 1.2, v));
      const ax = clipX(a.x);
      const bx = clipX(b.x);
      if (Math.abs(ax - bx) < 1) continue;
      const ay = a.y + ((ax - a.x) / (b.x - a.x)) * (b.y - a.y);
      const by = a.y + ((bx - a.x) / (b.x - a.x)) * (b.y - a.y);
      stripes.push(`M${ax.toFixed(1)} ${ay.toFixed(1)} L${bx.toFixed(1)} ${by.toFixed(1)}`);
    }
  }
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${-deg(angle)})`}>
      <rect x={x0} y={y0} width={len} height={wid} rx={Math.min(wid / 2, kind === "track" ? wid / 2 : 3)} fill={fill} stroke={color} strokeWidth={1.8} />
      {stripes.length > 0 && <path d={stripes.join(" ")} stroke={color} strokeWidth={1.1} opacity={0.75} fill="none" />}
    </g>
  );
}

/** A castor: a swivel pin with a small wheel trailing behind it, along `angle` (direction of travel). */
export function Castor({ cx, cy, angle, size = 14, color = C.ink }: { cx: number; cy: number; angle: number; size?: number; color?: string }) {
  const tx = cx - Math.cos(angle) * size * 0.55;
  const ty = cy + Math.sin(angle) * size * 0.55;
  return (
    <g>
      <line x1={cx} y1={cy} x2={tx} y2={ty} stroke={color} strokeWidth={2} />
      <Wheel cx={tx} cy={ty} len={size} wid={size * 0.42} angle={angle} color={color} />
      <circle cx={cx} cy={cy} r={3.4} fill={C.surface} stroke={color} strokeWidth={1.6} />
    </g>
  );
}

/**
 * The course's car, from above, at a world pose (the middle of its rear axle).
 * `k` is pixels per metre; (sx, sy) is the SVG position of the rear axle centre.
 */
export function CarTop({
  sx,
  sy,
  theta,
  k,
  steerLeft = 0,
  steerRight = 0,
  color = C.ink,
  fill = C.surface,
  ghost,
  outlineOnly,
}: {
  sx: number;
  sy: number;
  theta: number;
  k: number;
  steerLeft?: number;
  steerRight?: number;
  color?: string;
  fill?: string;
  ghost?: boolean;
  outlineOnly?: boolean;
}) {
  const w = (CAR.width / 2) * k;
  const tw = (CAR.track / 2) * k;
  const len = CAR.wheelLen * k;
  const wid = CAR.wheelW * k;
  const x0 = -CAR.rear * k;
  const x1 = (CAR.L + CAR.front) * k;
  const fx = CAR.L * k;
  if (outlineOnly)
    return (
      <g transform={`translate(${sx} ${sy}) rotate(${-deg(theta)})`}>
        <rect x={x0} y={-w} width={x1 - x0} height={2 * w} rx={0.3 * k} fill="none" stroke={color} strokeWidth={1.3} opacity={ghost ? 0.5 : 1} />
      </g>
    );
  return (
    <g transform={`translate(${sx} ${sy}) rotate(${-deg(theta)})`} opacity={ghost ? 0.45 : 1}>
      <rect x={x0} y={-w + wid * 0.35} width={x1 - x0} height={2 * w - wid * 0.7} rx={0.35 * k} fill={fill} stroke={color} strokeWidth={2} />
      <Wheel cx={0} cy={-tw} len={len} wid={wid} color={color} />
      <Wheel cx={0} cy={tw} len={len} wid={wid} color={color} />
      <Wheel cx={fx} cy={-tw} len={len} wid={wid} angle={steerLeft} color={color} />
      <Wheel cx={fx} cy={tw} len={len} wid={wid} angle={steerRight} color={color} />
      {/* windscreen, so the front is obvious */}
      <path
        d={`M${fx - 0.25 * k} ${-w + 0.35 * k} Q${fx + 0.05 * k} 0 ${fx - 0.25 * k} ${w - 0.35 * k}`}
        fill="none"
        stroke={color}
        strokeWidth={1.6}
        opacity={0.7}
      />
      <line x1={0} y1={-tw} x2={0} y2={tw} stroke={color} strokeWidth={1} opacity={0.35} />
      <circle cx={0} cy={0} r={2.6} fill={color} />
    </g>
  );
}

/** World pose → the props CarTop needs. */
export function carProps(p: Pose, X: (v: number) => number, Y: (v: number) => number, k: number) {
  return { sx: X(p.x), sy: Y(p.y), theta: p.theta, k };
}

/** The turning centre: a crosshair in ink, like the ICC in "Forward kinematics". */
export function TurnCentre({ x, y, label = "turning centre", anchor = "start" }: { x: number; y: number; label?: string; anchor?: "start" | "end" | "middle" }) {
  return (
    <g>
      <circle cx={x} cy={y} r={4.5} fill={C.ink2} />
      <line x1={x - 10} x2={x + 10} y1={y} y2={y} stroke={C.ink2} strokeWidth={1.4} />
      <line x1={x} x2={x} y1={y - 10} y2={y + 10} stroke={C.ink2} strokeWidth={1.4} />
      {label && (
        <Label x={x + (anchor === "start" ? 10 : anchor === "end" ? -10 : 0)} y={y - 12} anchor={anchor} color={C.ink2} weight={600} size={12}>
          {label}
        </Label>
      )}
    </g>
  );
}

/** A faint floor grid every `step` metres. */
export function FloorGrid({ X, Y, x0, x1, y0, y1, step = 1 }: { X: (v: number) => number; Y: (v: number) => number; x0: number; x1: number; y0: number; y1: number; step?: number }) {
  const v: number[] = [];
  for (let x = Math.ceil(x0 / step) * step; x <= x1 + 1e-9; x += step) v.push(x);
  const h: number[] = [];
  for (let y = Math.ceil(y0 / step) * step; y <= y1 + 1e-9; y += step) h.push(y);
  return (
    <g>
      {v.map((x) => (
        <line key={`v${x}`} x1={X(x)} x2={X(x)} y1={Y(y0)} y2={Y(y1)} stroke={C.line} />
      ))}
      {h.map((y) => (
        <line key={`h${y}`} y1={Y(y)} y2={Y(y)} x1={X(x0)} x2={X(x1)} stroke={C.line} />
      ))}
    </g>
  );
}

/** Pale tint for a region (opaque, so overlaps don't show seams). */
export const tint = (color: string, a = 0.12) => mix(color, a);
