/**
 * Maths shared by the forward-kinematics visuals: planar arms and differential drive.
 * World units are metres, angles are radians counter-clockwise from +x, y up.
 */

import { wrapAngle } from "@/lib/sim";

export type XY = { x: number; y: number };

/** Two-link planar arm: elbow and hand positions for joint angles t1 (shoulder) and t2 (elbow, relative). */
export function fk2(t1: number, t2: number, l1: number, l2: number) {
  const elbow = { x: l1 * Math.cos(t1), y: l1 * Math.sin(t1) };
  const hand = { x: elbow.x + l2 * Math.cos(t1 + t2), y: elbow.y + l2 * Math.sin(t1 + t2) };
  return { elbow, hand, phi: t1 + t2 };
}

/** A planar chain of revolute joints. Returns every joint position (base first, hand last) and each link's absolute angle. */
export function chain(angles: number[], lengths: number[], base: XY = { x: 0, y: 0 }) {
  const pts: XY[] = [base];
  const abs: number[] = [];
  let phi = 0;
  let p = base;
  for (let i = 0; i < lengths.length; i++) {
    phi += angles[i];
    p = { x: p.x + lengths[i] * Math.cos(phi), y: p.y + lengths[i] * Math.sin(phi) };
    pts.push(p);
    abs.push(phi);
  }
  return { pts, abs };
}

export type IkSolution = { t1: number; t2: number };

/**
 * Both two-link solutions for a hand at (x, y). `status` says how many there are:
 * "two" inside the ring, "stretched"/"folded" exactly on its edges, "far"/"near" outside it.
 * Outside the ring, `solutions` holds the closest pose (pointing at the target, stretched or folded).
 */
export function ik2(x: number, y: number, l1: number, l2: number, tol = 1e-6) {
  const r = Math.hypot(x, y);
  const a = Math.atan2(y, x);
  const rMax = l1 + l2;
  const rMin = Math.abs(l1 - l2);
  if (r > rMax + tol) return { status: "far" as const, r, solutions: [{ t1: a, t2: 0 }] };
  if (r < rMin - tol) return { status: "near" as const, r, solutions: [{ t1: l1 >= l2 ? a : a + Math.PI, t2: Math.PI }] };
  const c = Math.max(-1, Math.min(1, (r * r - l1 * l1 - l2 * l2) / (2 * l1 * l2)));
  const t2 = Math.acos(c);
  const sol = (s: 1 | -1): IkSolution => {
    const q2 = s * t2;
    return { t1: wrapAngle(a - Math.atan2(l2 * Math.sin(q2), l1 + l2 * Math.cos(q2))), t2: q2 };
  };
  if (Math.abs(r - rMax) <= tol) return { status: "stretched" as const, r, solutions: [{ t1: a, t2: 0 }] };
  if (Math.abs(r - rMin) <= tol) return { status: "folded" as const, r, solutions: [sol(1)] };
  return { status: "two" as const, r, solutions: [sol(-1), sol(1)] };
}

/** Closest distance from the shoulder a two-link arm can reach when its elbow bends at most ±maxBend. */
export function reachAtBend(bend: number, l1: number, l2: number) {
  return Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(bend));
}

/** Differential drive: wheel speeds (m/s) → forward speed v and turn rate ω, for wheels b metres apart. */
export function twist(vl: number, vr: number, b: number) {
  return { v: (vr + vl) / 2, omega: (vr - vl) / b };
}

export type Pose = { x: number; y: number; theta: number };

/** Exact pose after driving at constant v and ω for t seconds (a straight line or a circular arc). */
export function arcPose(p: Pose, v: number, omega: number, t: number): Pose {
  if (Math.abs(omega) < 1e-9) return { x: p.x + v * t * Math.cos(p.theta), y: p.y + v * t * Math.sin(p.theta), theta: p.theta };
  const th = p.theta + omega * t;
  const R = v / omega;
  return { x: p.x + R * (Math.sin(th) - Math.sin(p.theta)), y: p.y - R * (Math.cos(th) - Math.cos(p.theta)), theta: th };
}

/** SVG path through world points using two scales. */
export function pathD(pts: XY[], X: (v: number) => number, Y: (v: number) => number) {
  return pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" ");
}

export const DEG = Math.PI / 180;
