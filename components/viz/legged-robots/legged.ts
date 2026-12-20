/**
 * Maths shared by the legged-robots visuals: polygons and stability margins, leg IK, gait
 * schedules, the linear inverted pendulum, and the terrain used in "Why legs?".
 * World units are metres and seconds; y points up (or, in top views, to the robot's left).
 */

export type XY = { x: number; y: number };

export const G = 9.81;

/**
 * Round an SVG coordinate to 0.1 px. Trig results can differ in the last digit between the
 * server and the browser, which would upset hydration; rounding hides that.
 */
export const rnd = (v: number) => Math.round(v * 10) / 10;

/* ───────────── Polygons ───────────── */

const cross = (o: XY, a: XY, b: XY) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Convex hull (Andrew's monotone chain), counter-clockwise. Fewer than 3 distinct points come back as they are. */
export function convexHull(points: XY[]): XY[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length <= 2) return pts;
  const lower: XY[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-12) lower.pop();
    lower.push(p);
  }
  const upper: XY[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-12) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Closest point to p on the segment a–b. */
export function closestOnSegment(p: XY, a: XY, b: XY): XY {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return { x: a.x + t * dx, y: a.y + t * dy };
}

/**
 * Signed stability margin of point p against a support polygon (a convex hull, counter-clockwise):
 * the distance to the nearest edge, positive inside, negative outside. With one or two feet the
 * "polygon" is a point or a line, so the margin can't be positive. Null with no feet down.
 * Also returns the nearest point on the boundary, for drawing.
 */
export function stabilityMargin(p: XY, hull: XY[]): { margin: number; nearest: XY } | null {
  if (hull.length === 0) return null;
  if (hull.length === 1) return { margin: -Math.hypot(p.x - hull[0].x, p.y - hull[0].y), nearest: hull[0] };
  let best = Infinity;
  let nearest = hull[0];
  let inside = hull.length >= 3;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    if (hull.length === 2 && i === 1) break;
    if (cross(a, b, p) < 0) inside = false;
    const q = closestOnSegment(p, a, b);
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best) {
      best = d;
      nearest = q;
    }
  }
  return { margin: inside ? best : -best, nearest };
}

/** Mass-weighted average position. */
export function centreOfMass(parts: { m: number; x: number; y: number }[]): XY {
  let m = 0;
  let x = 0;
  let y = 0;
  for (const p of parts) {
    m += p.m;
    x += p.m * p.x;
    y += p.m * p.y;
  }
  return m > 0 ? { x: x / m, y: y / m } : { x: 0, y: 0 };
}

/* ───────────── Legs ───────────── */

/**
 * Two-link leg IK in a vertical plane (x forward, y up). Returns the knee and the foot the leg
 * actually reaches: if the target is too far it stretches straight towards it; too close, it folds.
 * `kneeBack` puts the knee behind the hip–foot line (the usual robot-dog leg).
 */
export function legIK(hip: XY, target: XY, l1: number, l2: number, kneeBack = true) {
  const dx = target.x - hip.x;
  const dy = target.y - hip.y;
  const d = Math.hypot(dx, dy);
  const dMax = l1 + l2 - 1e-6;
  const dMin = Math.abs(l1 - l2) + 1e-6;
  const dc = Math.max(dMin, Math.min(dMax, d));
  const reached = d <= l1 + l2 + 1e-9 && d >= Math.abs(l1 - l2) - 1e-9;
  const dir = Math.atan2(dy, dx);
  // angle between the hip–foot line and the thigh (law of cosines)
  const cosA = (l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc);
  const a = Math.acos(Math.max(-1, Math.min(1, cosA)));
  // the foot hangs below the hip (dir near −90°); "knee back" means the knee sits on the −x side
  const thigh = dir + (kneeBack ? -a : a);
  const knee = { x: hip.x + l1 * Math.cos(thigh), y: hip.y + l1 * Math.sin(thigh) };
  const foot = { x: hip.x + dc * Math.cos(dir), y: hip.y + dc * Math.sin(dir) };
  const cosK = (l1 * l1 + l2 * l2 - dc * dc) / (2 * l1 * l2);
  const kneeInside = Math.acos(Math.max(-1, Math.min(1, cosK))); // the angle inside the knee
  return { knee, foot, reached, distance: d, thigh, kneeBend: Math.PI - kneeInside };
}

/* ───────────── Gaits ───────────── */

export type LegDef = { id: string; name: string; x: number; y: number };

/** Neutral foot positions in the body frame (x forward, y left), metres. */
export const QUAD_LEGS: LegDef[] = [
  { id: "LF", name: "left front", x: 0.3, y: 0.22 },
  { id: "RF", name: "right front", x: 0.3, y: -0.22 },
  { id: "LH", name: "left hind", x: -0.3, y: 0.22 },
  { id: "RH", name: "right hind", x: -0.3, y: -0.22 },
];

export const HEX_LEGS: LegDef[] = [
  { id: "L1", name: "left front", x: 0.3, y: 0.26 },
  { id: "L2", name: "left middle", x: 0, y: 0.3 },
  { id: "L3", name: "left hind", x: -0.3, y: 0.26 },
  { id: "R1", name: "right front", x: 0.3, y: -0.26 },
  { id: "R2", name: "right middle", x: 0, y: -0.3 },
  { id: "R3", name: "right hind", x: -0.3, y: -0.26 },
];

export type GaitKey = "walk" | "trot" | "pace" | "bound" | "gallop" | "tripod" | "wave";

export const GAITS: Record<GaitKey, { name: string; body: "quad" | "hex"; offsets: Record<string, number>; duty: number }> = {
  walk: { name: "Walk", body: "quad", offsets: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, duty: 0.75 },
  trot: { name: "Trot", body: "quad", offsets: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 }, duty: 0.5 },
  pace: { name: "Pace", body: "quad", offsets: { LF: 0, LH: 0, RF: 0.5, RH: 0.5 }, duty: 0.5 },
  bound: { name: "Bound", body: "quad", offsets: { LF: 0, RF: 0, LH: 0.5, RH: 0.5 }, duty: 0.4 },
  gallop: { name: "Gallop", body: "quad", offsets: { RH: 0, LH: 0.1, RF: 0.5, LF: 0.6 }, duty: 0.3 },
  tripod: { name: "Tripod", body: "hex", offsets: { L1: 0, R2: 0, L3: 0, R1: 0.5, L2: 0.5, R3: 0.5 }, duty: 0.5 },
  wave: { name: "Wave", body: "hex", offsets: { L3: 0, L2: 1 / 6, L1: 2 / 6, R3: 3 / 6, R2: 4 / 6, R1: 5 / 6 }, duty: 5 / 6 },
};

/** Distance the body moves in one gait cycle (kept fixed; speed changes how often the cycle repeats). */
export const STRIDE = 0.3;

/** Is a leg with this phase offset on the ground at cycle phase u (0–1)? It touches down at its offset. */
export function inStance(u: number, offset: number, duty: number) {
  const s = (((u - offset) % 1) + 1) % 1;
  return s < duty;
}

/**
 * A foot's position in the body frame at cycle phase u. On the ground it slides backwards as the
 * body moves forwards; in the air it swings forwards to its next foothold. `lift` is 0 on the
 * ground and peaks at 1 halfway through the swing.
 */
export function footInBody(leg: LegDef, u: number, offset: number, duty: number, stride = STRIDE) {
  const s = (((u - offset) % 1) + 1) % 1;
  const reach = (stride * duty) / 2;
  if (s < duty) return { x: leg.x + reach - stride * s, y: leg.y, stance: true, lift: 0 };
  const k = (s - duty) / (1 - duty);
  const e = 0.5 - 0.5 * Math.cos(Math.PI * k);
  return { x: leg.x - reach + 2 * reach * e, y: leg.y, stance: false, lift: Math.sin(Math.PI * k) };
}

/** Support polygon and margin of the body centre at phase u. */
export function supportAt(legs: LegDef[], offsets: Record<string, number>, u: number, duty: number, stride = STRIDE) {
  const feet = legs.map((l) => ({ leg: l, ...footInBody(l, u, offsets[l.id] ?? 0, duty, stride) }));
  const down = feet.filter((f) => f.stance).map((f) => ({ x: f.x, y: f.y }));
  const hull = convexHull(down);
  const m = stabilityMargin({ x: 0, y: 0 }, hull);
  return { feet, hull, margin: m, count: down.length };
}

/** Fraction of the cycle with the body centre strictly inside the support polygon. */
export function stableFraction(legs: LegDef[], offsets: Record<string, number>, duty: number, n = 400, stride = STRIDE) {
  let ok = 0;
  for (let i = 0; i < n; i++) {
    const m = supportAt(legs, offsets, (i + 0.5) / n, duty, stride).margin;
    if (m && m.margin > 0) ok++;
  }
  return ok / n;
}

/* ───────────── Linear inverted pendulum ───────────── */

export const omegaOf = (h: number) => Math.sqrt(G / h);

/** Exact LIPM motion over a fixed foot p: x'' = ω²(x − p). */
export function lipm(x0: number, v0: number, p: number, t: number, w: number) {
  const c = Math.cosh(w * t);
  const s = Math.sinh(w * t);
  return { x: p + (x0 - p) * c + (v0 / w) * s, v: (x0 - p) * w * s + v0 * c };
}

export const capturePoint = (x: number, v: number, w: number) => x + v / w;

/* ───────────── Terrain (side view) ───────────── */

export type TerrainKind = "kerb" | "gap" | "stairs";

export type Terrain = {
  /** Height of the ground at x, or null over a gap. */
  height: (x: number) => number | null;
  /** Solid blocks to draw, in metres (x0..x1 wide, from y = bottom up to y = top). */
  blocks: { x0: number; x1: number; top: number }[];
  /** Edges a foot shouldn't land right on. */
  edges: number[];
  gap?: { x0: number; x1: number };
};

export const OBSTACLE_X = 1.5;
export const WORLD_END = 4.2;
export const STAIR = { rise: 0.15, tread: 0.3, n: 3 };

export function makeTerrain(kind: TerrainKind, size: number): Terrain {
  const a = OBSTACLE_X;
  if (kind === "kerb") {
    return {
      height: (x) => (x < a ? 0 : size),
      blocks: [
        { x0: -1, x1: a, top: 0 },
        { x0: a, x1: WORLD_END, top: size },
      ],
      edges: [a],
    };
  }
  if (kind === "gap") {
    const b = a + size;
    return {
      height: (x) => (x > a && x < b ? null : 0),
      blocks: [
        { x0: -1, x1: a, top: 0 },
        { x0: b, x1: WORLD_END, top: 0 },
      ],
      edges: [a, b],
      gap: { x0: a, x1: b },
    };
  }
  const { rise, tread, n } = STAIR;
  const blocks = [{ x0: -1, x1: a, top: 0 }];
  const edges: number[] = [];
  for (let i = 0; i < n; i++) {
    blocks.push({ x0: a + i * tread, x1: i === n - 1 ? WORLD_END : a + (i + 1) * tread, top: (i + 1) * rise });
    edges.push(a + i * tread);
  }
  return {
    height: (x) => {
      if (x < a) return 0;
      const i = Math.min(n - 1, Math.floor((x - a) / tread));
      return (i + 1) * rise;
    },
    blocks,
    edges,
  };
}
