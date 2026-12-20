/**
 * Navigation maths shared by this chapter's visuals: costmaps (inflation and A* on costs),
 * pure pursuit, and the dynamic window approach. Pure functions, no React.
 *
 * World units are metres with y up, angles radians counter-clockwise from +x.
 * Grids are row-major with row 0 at the TOP (like an image), so cell (r, c) has its centre at
 * x = (c + 0.5)·res, y = (rows − r − 0.5)·res.
 */

import { wrapAngle, type Pose, type Rect, type Vec } from "@/lib/sim";

/* ───────────── Grids and costmaps ───────────── */

/** Cost values, as in ROS 2 Nav2: 254 lethal (an obstacle), 253 inscribed (the robot would touch one). */
export const LETHAL = 254;
export const INSCRIBED = 253;

export interface Raster {
  cols: number;
  rows: number;
  /** Metres per cell. */
  res: number;
  /** 1 where the cell is occupied. */
  occ: Uint8Array;
}

export type Circle = { x: number; y: number; r: number };

export const cellX = (g: { res: number }, c: number) => (c + 0.5) * g.res;
export const cellY = (g: { res: number; rows: number }, r: number) => (g.rows - r - 0.5) * g.res;
export type GridShape = { cols: number; rows: number; res: number };
export const cellCentre = (g: GridShape, i: number): Vec => ({ x: cellX(g, i % g.cols), y: cellY(g, Math.floor(i / g.cols)) });
export function cellAt(g: GridShape, p: Vec) {
  const c = Math.floor(p.x / g.res);
  const r = g.rows - 1 - Math.floor(p.y / g.res);
  if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return -1;
  return r * g.cols + c;
}

/** Occupy every cell whose centre lies inside a rectangle or circle, plus a one-cell border wall. */
export function rasterise(cols: number, rows: number, res: number, rects: Rect[], circles: Circle[] = [], border = true): Raster {
  const occ = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * res;
      const y = (rows - r - 0.5) * res;
      let hit = border && (r === 0 || c === 0 || r === rows - 1 || c === cols - 1);
      for (const q of rects) if (!hit && x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1) hit = true;
      for (const q of circles) if (!hit && Math.hypot(x - q.x, y - q.y) < q.r) hit = true;
      occ[r * cols + c] = hit ? 1 : 0;
    }
  return { cols, rows, res, occ };
}

/**
 * Distance (m) from every cell centre to the centre of the nearest occupied cell. Brute force over
 * the obstacle cells that touch free space, which is plenty for a few thousand cells.
 * With `toEdge`, half a cell is taken off, so it's (about) the distance to the obstacle's edge.
 */
export function distanceMap(g: Raster, toEdge = false): Float64Array {
  const { cols, rows, occ, res } = g;
  const edge: number[] = [];
  for (let i = 0; i < occ.length; i++) {
    if (!occ[i]) continue;
    const r = Math.floor(i / cols);
    const c = i % cols;
    let touches = false;
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < rows && cc >= 0 && cc < cols && !occ[rr * cols + cc]) touches = true;
    }
    if (touches) edge.push(r, c);
  }
  const out = new Float64Array(occ.length);
  for (let i = 0; i < occ.length; i++) {
    if (occ[i]) continue;
    const r = Math.floor(i / cols);
    const c = i % cols;
    let best = Infinity;
    for (let k = 0; k < edge.length; k += 2) {
      const dr = edge[k] - r;
      const dc = edge[k + 1] - c;
      const d2 = dr * dr + dc * dc;
      if (d2 < best) best = d2;
    }
    out[i] = (Math.sqrt(best) - (toEdge ? 0.5 : 0)) * res;
  }
  return out;
}

/**
 * The cost of a cell at distance d from the nearest obstacle (Nav2's inflation rule):
 * 254 on the obstacle, 253 within the robot's radius, then an exponential fall-off over the
 * margin, then 0.
 */
export function costOf(d: number, robotR: number, margin: number, scaling: number) {
  if (d <= 1e-9) return LETHAL;
  if (d <= robotR + 1e-9) return INSCRIBED;
  if (d > robotR + margin + 1e-9) return 0;
  return Math.max(1, Math.round((INSCRIBED - 1) * Math.exp(-scaling * (d - robotR))));
}

export function costmapFrom(dist: Float64Array, occ: Uint8Array, robotR: number, margin: number, scaling: number) {
  const out = new Uint8Array(dist.length);
  for (let i = 0; i < dist.length; i++) out[i] = occ[i] ? LETHAL : costOf(dist[i], robotR, margin, scaling);
  return out;
}

/** A tiny binary min-heap of [priority, tiebreak, value]. */
class Heap {
  private a: [number, number, number][] = [];
  get size() {
    return this.a.length;
  }
  private less(x: [number, number, number], y: [number, number, number]) {
    return x[0] !== y[0] ? x[0] < y[0] : x[1] < y[1];
  }
  push(item: [number, number, number]) {
    const a = this.a;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l], a[m])) m = l;
        if (r < a.length && this.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

const MOVES: [number, number, number][] = [
  [-1, 0, 1],
  [1, 0, 1],
  [0, -1, 1],
  [0, 1, 1],
  [-1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [1, 1, Math.SQRT2],
];

/**
 * A* on a costmap, 8 neighbours. Cells at `blockAt` or above can't be entered. Each move costs
 * its length × (1 + weight × cost / 252), so expensive cells near obstacles are avoided when
 * there's room. Returns the cells of the path, or null.
 */
export function astarCost(
  g: { cols: number; rows: number },
  cost: Uint8Array,
  start: number,
  goal: number,
  weight: number,
  blockAt = INSCRIBED,
): number[] | null {
  const { cols, rows } = g;
  const n = cols * rows;
  if (cost[start] >= blockAt || cost[goal] >= blockAt) return null;
  const gs = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const gr = Math.floor(goal / cols);
  const gc = goal % cols;
  const h = (i: number) => {
    const dr = Math.abs(Math.floor(i / cols) - gr);
    const dc = Math.abs((i % cols) - gc);
    return Math.max(dr, dc) + (Math.SQRT2 - 1) * Math.min(dr, dc);
  };
  const heap = new Heap();
  gs[start] = 0;
  heap.push([h(start), h(start), start]);
  const ok = (r: number, c: number) => r >= 0 && c >= 0 && r < rows && c < cols && cost[r * cols + c] < blockAt;
  while (heap.size) {
    const [, , i] = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    if (i === goal) break;
    const r = Math.floor(i / cols);
    const c = i % cols;
    for (const [dr, dc, len] of MOVES) {
      const rr = r + dr;
      const cc = c + dc;
      if (!ok(rr, cc)) continue;
      if (dr && dc && (!ok(r + dr, c) || !ok(r, c + dc))) continue;
      const j = rr * cols + cc;
      if (done[j]) continue;
      const ng = gs[i] + len * (1 + (weight * cost[j]) / (INSCRIBED - 1));
      if (ng < gs[j] - 1e-12) {
        gs[j] = ng;
        parent[j] = i;
        const hj = h(j);
        heap.push([ng + hj, hj, j]);
      }
    }
  }
  if (!done[goal]) return null;
  const path = [goal];
  while (path[path.length - 1] !== start) path.push(parent[path[path.length - 1]]);
  return path.reverse();
}

/* ───────────── Paths ───────────── */

export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

export function pathLength(p: Vec[]) {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]);
  return s;
}

/** Points every `step` metres along a polyline (corners kept). */
export function densify(pts: Vec[], step: number): Vec[] {
  const out: Vec[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

/** Round the corners of a polyline with circular fillets of radius `rad` (where they fit). */
export function filletPolyline(pts: Vec[], rad: number, step = 0.02): Vec[] {
  const out: Vec[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const u = { x: (a.x - b.x) / dist(a, b), y: (a.y - b.y) / dist(a, b) };
    const w = { x: (c.x - b.x) / dist(b, c), y: (c.y - b.y) / dist(b, c) };
    const turn = Math.acos(Math.max(-1, Math.min(1, u.x * w.x + u.y * w.y)));
    const t = Math.min(rad / Math.tan(turn / 2), dist(a, b) / 2, dist(b, c) / 2);
    const p1 = { x: b.x + u.x * t, y: b.y + u.y * t };
    const p2 = { x: b.x + w.x * t, y: b.y + w.y * t };
    out.push(p1);
    // quadratic Bézier through the corner (close to a circular fillet)
    const n = Math.max(2, Math.ceil((2 * t) / step));
    for (let k = 1; k < n; k++) {
      const s = k / n;
      out.push({
        x: (1 - s) * (1 - s) * p1.x + 2 * (1 - s) * s * b.x + s * s * p2.x,
        y: (1 - s) * (1 - s) * p1.y + 2 * (1 - s) * s * b.y + s * s * p2.y,
      });
    }
    out.push(p2);
  }
  out.push(pts[pts.length - 1]);
  return densify(out, step);
}

/** Index of the path point closest to p, searching indices [from, to). */
export function closestIndex(path: Vec[], p: Vec, from = 0, to = path.length) {
  let best = from;
  let bd = Infinity;
  for (let i = Math.max(0, from); i < Math.min(path.length, to); i++) {
    const d = (path[i].x - p.x) ** 2 + (path[i].y - p.y) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** First path index at or after `from` that is at least L away from p (the last point if none). */
export function lookaheadIndex(path: Vec[], p: Vec, L: number, from: number) {
  for (let i = from; i < path.length; i++) if (dist(path[i], p) >= L) return i;
  return path.length - 1;
}

/** Signed distance from p to the path near index i: positive when p is left of the path. */
export function crossTrack(path: Vec[], i: number, p: Vec) {
  const a = path[Math.max(0, i - 1)];
  const b = path[Math.min(path.length - 1, i + 1)];
  const tx = b.x - a.x;
  const ty = b.y - a.y;
  const len = Math.hypot(tx, ty) || 1;
  // distance to the segment through the closest point
  const q = path[i];
  const along = ((p.x - q.x) * tx + (p.y - q.y) * ty) / len;
  const side = (tx * (p.y - q.y) - ty * (p.x - q.x)) / len;
  const d = Math.sqrt(Math.max(0, (p.x - q.x) ** 2 + (p.y - q.y) ** 2 - along * along));
  return side >= 0 ? d : -d;
}

/**
 * Pure pursuit geometry: the arc from the robot's pose through a target point.
 * α is the angle from the heading to the target, Ld its distance, κ = 2 sin α / Ld the curvature.
 */
export function pursuit(pose: Pose, target: Vec) {
  const dx = target.x - pose.x;
  const dy = target.y - pose.y;
  const Ld = Math.hypot(dx, dy);
  const alpha = wrapAngle(Math.atan2(dy, dx) - pose.theta);
  const kappa = Ld < 1e-9 ? 0 : (2 * Math.sin(alpha)) / Ld;
  return { alpha, Ld, kappa };
}

export interface PursuitSample {
  t: number;
  x: number;
  y: number;
  theta: number;
  /** The lookahead point the controller is chasing. */
  cx: number;
  cy: number;
  omega: number;
  cte: number;
}

export interface PursuitConfig {
  v: number;
  /** Controller period (s): ω is held between updates. */
  period: number;
  /** Physics step (s). */
  dt: number;
  /** Motors reach a new turn rate with this time constant (s). */
  lag: number;
  wMax: number;
  maxT: number;
}

export const PURSUIT_DEFAULTS: PursuitConfig = { v: 0.6, period: 0.1, dt: 0.01, lag: 0.12, wMax: 2.5, maxT: 40 };

/** Drive a differential-drive robot along `path` with pure pursuit. Deterministic. */
export function simulatePursuit(path: Vec[], L: number, start: Pose, cfg: PursuitConfig = PURSUIT_DEFAULTS) {
  let { x, y, theta } = start;
  let omega = 0;
  let cmd = 0;
  let t = 0;
  let next = 0;
  let near = 0;
  let carrot = path[0];
  const out: PursuitSample[] = [];
  const end = path[path.length - 1];
  let arrived = false;
  while (t < cfg.maxT) {
    if (t >= next - 1e-9) {
      near = closestIndex(path, { x, y }, near, near + 200);
      const k = lookaheadIndex(path, { x, y }, L, near);
      carrot = path[k];
      const { kappa } = pursuit({ x, y, theta }, carrot);
      cmd = Math.max(-cfg.wMax, Math.min(cfg.wMax, cfg.v * kappa));
      next += cfg.period;
    }
    omega += (cmd - omega) * Math.min(1, cfg.dt / cfg.lag);
    x += cfg.v * Math.cos(theta) * cfg.dt;
    y += cfg.v * Math.sin(theta) * cfg.dt;
    theta = wrapAngle(theta + omega * cfg.dt);
    t += cfg.dt;
    const ni = closestIndex(path, { x, y }, near, near + 200);
    if (out.length === 0 || t - out[out.length - 1].t >= 0.04 - 1e-9)
      out.push({ t, x, y, theta, cx: carrot.x, cy: carrot.y, omega, cte: crossTrack(path, ni, { x, y }) });
    if (ni >= path.length - 2 && dist({ x, y }, end) < 0.06) {
      arrived = true;
      break;
    }
  }
  return { samples: out, arrived };
}

/* ───────────── Dynamic window approach ───────────── */

export interface DwaConfig {
  vMax: number;
  wMax: number;
  /** Acceleration limits (m/s², rad/s²). */
  aV: number;
  aW: number;
  /** Control period (s): the window is what's reachable in one period. */
  period: number;
  /** How far ahead each candidate is simulated (s). */
  horizon: number;
  simDt: number;
  nV: number;
  nW: number;
  robotR: number;
  /** Clearance at which the clearance score saturates (m). */
  clearCap: number;
  /** Close enough to the goal to stop (m). */
  goalTol: number;
}

export const DWA_DEFAULTS: DwaConfig = {
  vMax: 0.8,
  wMax: 1.6,
  aV: 1.0,
  aW: 4.0,
  period: 0.25,
  horizon: 2.0,
  simDt: 0.1,
  nV: 5,
  nW: 11,
  robotR: 0.22,
  clearCap: 0.5,
  goalTol: 0.25,
};

export interface Weights {
  progress: number;
  clearance: number;
  speed: number;
}

export function dynWindow(v0: number, w0: number, c: DwaConfig) {
  return {
    vLo: Math.max(0, v0 - c.aV * c.period),
    vHi: Math.min(c.vMax, v0 + c.aV * c.period),
    wLo: Math.max(-c.wMax, w0 - c.aW * c.period),
    wHi: Math.min(c.wMax, w0 + c.aW * c.period),
  };
}

/** Simulate constant (v, ω) for `horizon` seconds. */
export function rollout(p: Pose, v: number, w: number, horizon: number, simDt: number): Pose[] {
  const out: Pose[] = [p];
  let { x, y, theta } = p;
  const n = Math.round(horizon / simDt);
  for (let k = 0; k < n; k++) {
    x += v * Math.cos(theta) * simDt;
    y += v * Math.sin(theta) * simDt;
    theta += w * simDt;
    out.push({ x, y, theta });
  }
  return out;
}

export interface Candidate {
  v: number;
  w: number;
  traj: Pose[];
  /** Smallest gap between the robot's edge and an obstacle along the arc (m). */
  clear: number;
  collides: boolean;
  progress: number;
  clearance: number;
  speed: number;
  total: number;
}

/**
 * Score one arc. Each term is roughly between 0 and 1:
 * progress: how much closer the arc gets to the goal, as a fraction of the most any arc could
 * gain (vMax × horizon); clearance: the smallest gap to an obstacle along the arc, capped
 * at clearCap; speed: v / vMax.
 */
export function scoreArc(traj: Pose[], v: number, goal: Vec, clear: number, c: DwaConfig, w: Weights) {
  let closest = Infinity;
  for (const p of traj) closest = Math.min(closest, dist(p, goal));
  const progress = (dist(traj[0], goal) - closest) / (c.vMax * c.horizon);
  const clearance = Math.max(0, Math.min(clear, c.clearCap)) / c.clearCap;
  const speed = v / c.vMax;
  return { progress, clearance, speed, total: w.progress * progress + w.clearance * clearance + w.speed * speed };
}

/**
 * One DWA decision. `gap(p)` is the distance from a point to the nearest obstacle surface.
 * Returns every candidate and the index of the best collision-free one (−1 if none).
 */
export function dwaDecide(pose: Pose, v0: number, w0: number, goal: Vec, gap: (p: Vec) => number, wts: Weights, c: DwaConfig) {
  const win = dynWindow(v0, w0, c);
  const cands: Candidate[] = [];
  for (let i = 0; i < c.nV; i++) {
    const v = c.nV === 1 ? win.vHi : win.vLo + ((win.vHi - win.vLo) * i) / (c.nV - 1);
    for (let j = 0; j < c.nW; j++) {
      const w = c.nW === 1 ? 0 : win.wLo + ((win.wHi - win.wLo) * j) / (c.nW - 1);
      let traj = rollout(pose, v, w, c.horizon, c.simDt);
      // An arc that reaches the goal ends there: the robot would stop.
      const k = traj.findIndex((p) => dist(p, goal) < c.goalTol);
      if (k >= 0) traj = traj.slice(0, k + 1);
      let clear = Infinity;
      for (const p of traj) clear = Math.min(clear, gap(p) - c.robotR);
      const collides = clear <= 0;
      const s = scoreArc(traj, v, goal, clear, c, wts);
      cands.push({ v, w, traj, clear, collides, ...s });
    }
  }
  let best = -1;
  for (let k = 0; k < cands.length; k++) if (!cands[k].collides && (best < 0 || cands[k].total > cands[best].total + 1e-12)) best = k;
  return { cands, best, win };
}

/** Distance from p to the nearest of some circles. */
export const gapToCircles = (circles: Circle[]) => (p: Vec) => {
  let d = Infinity;
  for (const o of circles) d = Math.min(d, Math.hypot(p.x - o.x, p.y - o.y) - o.r);
  return d;
};
