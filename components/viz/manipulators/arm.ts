/**
 * Maths shared by the manipulator visuals: planar arm kinematics, motion profiles,
 * gravity torques and grasp checks. World units are metres, kilograms, seconds and radians
 * (counter-clockwise from +x, y up), unless a name says otherwise.
 */

export type XY = { x: number; y: number };

export const G = 9.81;
export const DEG = Math.PI / 180;

/** Round an SVG coordinate to 0.1 px so server and browser trig agree (no hydration warnings). */
export const rnd = (v: number) => Math.round(v * 10) / 10;

/* ───────────── kinematics ───────────── */

/** Two-link planar arm: elbow and hand for joint angles t1 (shoulder, from +x) and t2 (elbow, relative). */
export function fk2(t1: number, t2: number, l1: number, l2: number) {
  const elbow = { x: l1 * Math.cos(t1), y: l1 * Math.sin(t1) };
  const hand = { x: elbow.x + l2 * Math.cos(t1 + t2), y: elbow.y + l2 * Math.sin(t1 + t2) };
  return { elbow, hand };
}

/**
 * Two-link IK. `bend` = -1 bends the elbow clockwise (θ2 < 0), +1 counter-clockwise.
 * Returns null when (x, y) is out of reach.
 */
export function ik2(x: number, y: number, l1: number, l2: number, bend: 1 | -1) {
  const c = (x * x + y * y - l1 * l1 - l2 * l2) / (2 * l1 * l2);
  if (c > 1 + 1e-9 || c < -1 - 1e-9) return null;
  const t2 = bend * Math.acos(Math.max(-1, Math.min(1, c)));
  const t1 = Math.atan2(y, x) - Math.atan2(l2 * Math.sin(t2), l1 + l2 * Math.cos(t2));
  return { t1, t2 };
}

/** The IK solution whose elbow sits higher (y up): "elbow up" for an arm in a vertical plane. */
export function ikElbowUp(x: number, y: number, l1: number, l2: number) {
  const a = ik2(x, y, l1, l2, -1);
  const b = ik2(x, y, l1, l2, 1);
  if (!a || !b) return a ?? b;
  return Math.sin(a.t1) >= Math.sin(b.t1) ? a : b;
}

/** Unwrap b so it is within π of a (keeps joint angles continuous along a path). */
export function unwrapNear(a: number, b: number) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d;
}

/* ───────────── motion profiles (normalised: s goes 0 → 1 as τ = t/T goes 0 → 1) ───────────── */

/** Trapezoidal velocity profile for a move of `d` (any unit) with speed and acceleration limits. */
export function trapezoid(d: number, vMax: number, aMax: number) {
  const vPeak = Math.min(vMax, Math.sqrt(d * aMax));
  const ta = vPeak / aMax;
  const T = d > 0 ? d / vPeak + ta : 0;
  const at = (t: number) => {
    if (t <= 0) return { p: 0, v: 0, a: 0 };
    if (t < ta) return { p: 0.5 * aMax * t * t, v: aMax * t, a: aMax };
    if (t < T - ta) return { p: 0.5 * aMax * ta * ta + vPeak * (t - ta), v: vPeak, a: 0 };
    if (t < T) {
      const r = T - t;
      return { p: d - 0.5 * aMax * r * r, v: aMax * r, a: -aMax };
    }
    return { p: d, v: 0, a: 0 };
  };
  return { vPeak, ta, T, triangle: vPeak < vMax - 1e-9, at };
}

export type Shape = "trapezoid" | "cubic" | "quintic";

/**
 * Position, speed and acceleration of a move of `d` that takes `T` seconds, for three classic shapes.
 * The trapezoid accelerates for T/3, cruises for T/3 and brakes for T/3.
 */
export function profileAt(shape: Shape, d: number, T: number, t: number) {
  const tau = Math.max(0, Math.min(1, t / T));
  if (t <= 0 || t >= T) return { p: t <= 0 ? 0 : d, v: 0, a: 0 };
  if (shape === "cubic")
    return {
      p: d * (3 * tau ** 2 - 2 * tau ** 3),
      v: (d / T) * (6 * tau - 6 * tau ** 2),
      a: (d / (T * T)) * (6 - 12 * tau),
    };
  if (shape === "quintic")
    return {
      p: d * (10 * tau ** 3 - 15 * tau ** 4 + 6 * tau ** 5),
      v: (d / T) * (30 * tau ** 2 - 60 * tau ** 3 + 30 * tau ** 4),
      a: (d / (T * T)) * (60 * tau - 180 * tau ** 2 + 120 * tau ** 3),
    };
  const ta = T / 3;
  const vp = d / (T - ta);
  return trapezoid(d, vp, vp / ta).at(t);
}

/** Quintic easing 0 → 1 (zero speed and acceleration at both ends). */
export const quintic = (tau: number) => {
  const s = Math.max(0, Math.min(1, tau));
  return 10 * s ** 3 - 15 * s ** 4 + 6 * s ** 5;
};

/* ───────────── statics ───────────── */

/**
 * Torques (N·m, counter-clockwise positive) the two motors of an arm in a vertical plane must supply
 * to hold it still: each link's mass at its centre, a payload at the hand.
 */
export function gravityTorques(t1: number, t2: number, m1: number, m2: number, l1: number, l2: number, payload: number) {
  const c1 = Math.cos(t1);
  const c12 = Math.cos(t1 + t2);
  const tau2 = G * c12 * (m2 * l2 * 0.5 + payload * l2);
  const tau1 = G * c1 * (m1 * l1 * 0.5 + (m2 + payload) * l1) + tau2;
  return { tau1, tau2 };
}

/* ───────────── grasping ───────────── */

/** Smallest squeeze (N) for `fingers` friction contacts to hold a weight with friction coefficient mu. */
export const minSqueeze = (mass: number, mu: number, fingers = 2) => (mass * G) / (fingers * mu);

/** Shortest distance from point p to segment ab, and the closest point. */
export function closestOnSegment(p: XY, a: XY, b: XY) {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const len2 = ex * ex + ey * ey || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / len2));
  const q = { x: a.x + ex * t, y: a.y + ey * t };
  return { q, t, d: Math.hypot(p.x - q.x, p.y - q.y) };
}

/** SVG path through world points using two scales. */
export function pathD(pts: XY[], X: (v: number) => number, Y: (v: number) => number) {
  return pts.map((p, i) => `${i ? "L" : "M"}${rnd(X(p.x))} ${rnd(Y(p.y))}`).join(" ");
}
