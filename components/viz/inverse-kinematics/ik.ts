/**
 * Maths shared by the inverse-kinematics visuals: forward and inverse kinematics of a
 * two-link arm, Jacobians, the velocity ellipse, and one step of each iterative IK method
 * for an arm with any number of links. Angles are radians, y points up, lengths in metres.
 */

export type XY = { x: number; y: number };
export type Mat2 = [[number, number], [number, number]];

/** The two-link arm used throughout the chapter: a 1.0 m upper link and a 0.6 m forearm. */
export const L1 = 1.0;
export const L2 = 0.6;
export const REACH_OUT = L1 + L2;
export const REACH_IN = Math.abs(L1 - L2);

/** The three-link arm used in the iterative-IK lesson and the project. */
export const LINKS3 = [0.8, 0.6, 0.4];

export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;
/** A number with a proper minus sign, e.g. fmt(-74.04, 0) → "−74". */
export const fmt = (v: number, digits = 0) => {
  const s = v.toFixed(digits);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s.replace("-", "\u2212");
};
export const fmtDeg = (radians: number, digits = 0) => `${fmt((radians * 180) / Math.PI, digits)}°`;

export const wrap = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/** Elbow and hand of a two-link arm with its shoulder at the origin. */
export function fk2(t1: number, t2: number, l1 = L1, l2 = L2) {
  const elbow = { x: l1 * Math.cos(t1), y: l1 * Math.sin(t1) };
  const hand = { x: elbow.x + l2 * Math.cos(t1 + t2), y: elbow.y + l2 * Math.sin(t1 + t2) };
  return { elbow, hand };
}

/** cos θ2 from the law of cosines (outside [−1, 1] means out of reach). */
export const cosElbow = (x: number, y: number, l1 = L1, l2 = L2) => (x * x + y * y - l1 * l1 - l2 * l2) / (2 * l1 * l2);

/**
 * Analytic IK for the two-link arm. Elbow up bends clockwise (θ2 ≤ 0), elbow down counter-clockwise.
 * Returns null when the target is out of reach (a hair of tolerance for points exactly on the edge).
 */
export function ik2(x: number, y: number, elbowUp: boolean, l1 = L1, l2 = L2) {
  let c = cosElbow(x, y, l1, l2);
  if (c > 1 + 1e-9 || c < -1 - 1e-9) return null;
  c = Math.max(-1, Math.min(1, c));
  const t2 = (elbowUp ? -1 : 1) * Math.acos(c);
  const t1 = Math.atan2(y, x) - Math.atan2(l2 * Math.sin(t2), l1 + l2 * Math.cos(t2));
  return { t1: wrap(t1), t2 };
}

/** Closest pose to an unreachable target: straight towards it (too far) or folded towards it (too close). */
export function closestPose(x: number, y: number, l1 = L1, l2 = L2) {
  const phi = Math.atan2(y, x);
  if (Math.hypot(x, y) >= (l1 + l2 + Math.abs(l1 - l2)) / 2) return { t1: phi, t2: 0 };
  // Folded: link 1 points at the target if it's the longer one, away from it otherwise.
  return l1 >= l2 ? { t1: phi, t2: Math.PI } : { t1: phi + Math.PI, t2: Math.PI };
}

/** Jacobian of the two-link arm: column i is how fast the hand moves per rad/s of joint i. */
export function jac2(t1: number, t2: number, l1 = L1, l2 = L2): Mat2 {
  const s1 = Math.sin(t1);
  const c1 = Math.cos(t1);
  const s12 = Math.sin(t1 + t2);
  const c12 = Math.cos(t1 + t2);
  return [
    [-l1 * s1 - l2 * s12, -l2 * s12],
    [l1 * c1 + l2 * c12, l2 * c12],
  ];
}

export const det2 = (m: Mat2) => m[0][0] * m[1][1] - m[0][1] * m[1][0];

export function solve2(m: Mat2, b: [number, number]): [number, number] | null {
  const d = det2(m);
  if (Math.abs(d) < 1e-12) return null;
  return [(b[0] * m[1][1] - m[0][1] * b[1]) / d, (m[0][0] * b[1] - m[1][0] * b[0]) / d];
}

/**
 * The velocity ellipse { J u : |u| = 1 } of a 2×2 Jacobian: half-axes (singular values) and the
 * world angle of the long axis.
 */
export function velocityEllipse(J: Mat2) {
  // J Jᵀ = [[a, b], [b, c]]
  const a = J[0][0] ** 2 + J[0][1] ** 2;
  const b = J[0][0] * J[1][0] + J[0][1] * J[1][1];
  const c = J[1][0] ** 2 + J[1][1] ** 2;
  const mean = (a + c) / 2;
  const diff = Math.sqrt(((a - c) / 2) ** 2 + b * b);
  const big = Math.sqrt(Math.max(0, mean + diff));
  const small = Math.sqrt(Math.max(0, mean - diff));
  const angle = 0.5 * Math.atan2(2 * b, a - c);
  return { big, small, angle };
}

/* ───────────── Arms with any number of links ───────────── */

/** Joint positions of a planar chain with its base at the origin: [base, joint 2, …, hand]. */
export function chain(thetas: number[], lengths: number[]): XY[] {
  const pts: XY[] = [{ x: 0, y: 0 }];
  let a = 0;
  let x = 0;
  let y = 0;
  thetas.forEach((t, i) => {
    a += t;
    x += lengths[i] * Math.cos(a);
    y += lengths[i] * Math.sin(a);
    pts.push({ x, y });
  });
  return pts;
}

/** 2×n Jacobian of a planar chain: column i is (hand − joint i) turned by 90°. */
export function chainJacobian(thetas: number[], lengths: number[]) {
  const p = chain(thetas, lengths);
  const h = p[p.length - 1];
  return thetas.map((_, i) => ({ x: -(h.y - p[i].y), y: h.x - p[i].x }));
}

export type Method = "transpose" | "pinv" | "dls" | "ccd";

/**
 * One iteration of an IK method. `param` is the step size α for the transpose method and the
 * damping λ for damped least squares (ignored otherwise).
 */
export function ikStep(method: Method, thetas: number[], lengths: number[], target: XY, param: number): number[] {
  if (method === "ccd") {
    const th = [...thetas];
    for (let i = th.length - 1; i >= 0; i--) {
      const p = chain(th, lengths);
      const h = p[p.length - 1];
      const j = p[i];
      const a1 = Math.atan2(h.y - j.y, h.x - j.x);
      const a2 = Math.atan2(target.y - j.y, target.x - j.x);
      th[i] += wrap(a2 - a1);
    }
    return th;
  }
  const p = chain(thetas, lengths);
  const h = p[p.length - 1];
  const e: [number, number] = [target.x - h.x, target.y - h.y];
  const cols = chainJacobian(thetas, lengths);
  if (method === "transpose") return thetas.map((t, i) => t + param * (cols[i].x * e[0] + cols[i].y * e[1]));
  // J Jᵀ (+ λ² I), then Δθ = Jᵀ (J Jᵀ + λ² I)⁻¹ e
  const lam2 = method === "dls" ? param * param : 0;
  let a = lam2;
  let b = 0;
  let c = lam2;
  for (const col of cols) {
    a += col.x * col.x;
    b += col.x * col.y;
    c += col.y * col.y;
  }
  const M: Mat2 = [
    [a, b],
    [b, c],
  ];
  let v = solve2(M, e);
  if (!v) {
    // Exactly singular (only possible without damping): pseudo-inverse of the rank-1 matrix.
    const tr = a + c;
    if (tr < 1e-12) return thetas;
    const ux = a > c ? a : b;
    const uy = a > c ? b : c;
    const n = Math.hypot(ux, uy) || 1;
    const k = ((ux / n) * e[0] + (uy / n) * e[1]) / tr;
    v = [(k * ux) / n, (k * uy) / n];
  }
  return thetas.map((t, i) => t + cols[i].x * v![0] + cols[i].y * v![1]);
}

/** Point on the arm's reach: the hand position for joint angles, as a world point. */
export const handOf = (thetas: number[], lengths: number[]) => {
  const p = chain(thetas, lengths);
  return p[p.length - 1];
};
