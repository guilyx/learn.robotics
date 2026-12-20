/**
 * Shared maths for the mapping chapter: the room, simulated lidar scans, occupancy-grid
 * updates in log-odds, and the drifting robot of the SLAM lesson.
 * World units are metres, angles radians, y up.
 */

import { castRay, rectSegments, wrapAngle, type Pose, type Rect, type Segment, type Vec } from "@/lib/sim";
import { noiseSource } from "@/lib/data";

/* ───────────── The room (lidar and occupancy-grid lessons) ───────────── */

export const ROOM: Rect = { x0: 0, y0: 0, x1: 8, y1: 5 };

/** Furniture and inner walls. Every edge sits on a multiple of 0.1 m (a cell centre of the 0.1 m grid). */
export const FURNITURE: Rect[] = [
  { x0: 3.9, y0: 0, x1: 4.1, y1: 2.8 }, // partition wall
  { x0: 1.0, y0: 3.2, x1: 2.3, y1: 4.0 }, // table
  { x0: 5.5, y0: 4.3, x1: 7.0, y1: 5.0 }, // cabinet
  { x0: 6.0, y0: 1.4, x1: 6.4, y1: 1.8 }, // pillar
  { x0: 1.5, y0: 0.9, x1: 2.5, y1: 1.4 }, // crate
];

export const ROOM_SEGS: Segment[] = [...rectSegments(ROOM), ...FURNITURE.flatMap(rectSegments)];

export type Beam = {
  /** Angle in the robot's frame (radians, 0 = straight ahead). */
  angle: number;
  /** Reported range in metres (maxRange when nothing came back). */
  range: number;
  /** True if the beam came back from something within max range. */
  hit: boolean;
};

/** Beam angles in the robot frame, evenly spaced from −180° (behind) round to just under 180°. */
export function beamAngles(n: number) {
  return Array.from({ length: n }, (_, i) => -Math.PI + (i * 2 * Math.PI) / n);
}

/**
 * A 360° lidar scan from `pose`. Noise is seeded per beam index, so moving the robot keeps the
 * same noise pattern and the noise slider scales it.
 */
export function scan(
  pose: Pose,
  opts: { n: number; maxRange: number; noise?: number; seed?: number; segs?: Segment[] },
): Beam[] {
  const { n, maxRange, noise = 0, seed = 1, segs = ROOM_SEGS } = opts;
  const src = noiseSource(seed);
  return beamAngles(n).map((angle) => {
    const e = src.normal(1);
    const r = castRay(pose, pose.theta + angle, segs, Infinity);
    if (r > maxRange) return { angle, range: maxRange, hit: false };
    return { angle, range: Math.max(0.02, r + noise * e), hit: true };
  });
}

/** End point of a beam in the world. */
export function beamEnd(pose: Pose, b: { angle: number; range: number }): Vec {
  const a = pose.theta + b.angle;
  return { x: pose.x + b.range * Math.cos(a), y: pose.y + b.range * Math.sin(a) };
}

/* ───────────── Occupancy grid ───────────── */

export const CELL = 0.1; // metres per cell
/** Grid origin, half a cell outside the room so that cell centres land on whole decimetres. */
export const GX0 = -CELL / 2;
export const GY0 = -CELL / 2;
export const NX = Math.round((ROOM.x1 - ROOM.x0) / CELL) + 1; // 81
export const NY = Math.round((ROOM.y1 - ROOM.y0) / CELL) + 1; // 51

/** The cell containing a world point, as [column, row]. */
export const cellOf = (x: number, y: number): [number, number] => [
  Math.floor((x - GX0) / CELL),
  Math.floor((y - GY0) / CELL),
];

/** Classic integer Bresenham line between two cells, both ends included. */
export function bresenham(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (let guard = 0; guard < 10000; guard++) {
    out.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
  return out;
}

/** Log-odds of a probability, and back. */
export const logOdds = (p: number) => Math.log(p / (1 - p));
export const prob = (l: number) => 1 - 1 / (1 + Math.exp(l));

/** The inverse sensor model: a hit says "70% occupied", a pass-through says "40% occupied". */
export const P_HIT = 0.7;
export const P_PASS = 0.4;
export const L_OCC = logOdds(P_HIT); // +0.847
export const L_FREE = logOdds(P_PASS); // −0.405
export const L_MIN = -2;
export const L_MAX = 3.5;

/** Ground truth: a cell is occupied if any obstacle covers part of it (walls cover the border cells). */
export function trueGrid(rects: Rect[] = FURNITURE) {
  const g = new Uint8Array(NX * NY);
  for (let j = 0; j < NY; j++) {
    const y0 = GY0 + j * CELL;
    const y1 = y0 + CELL;
    for (let i = 0; i < NX; i++) {
      const x0 = GX0 + i * CELL;
      const x1 = x0 + CELL;
      const outside = x0 < ROOM.x0 - 1e-9 || x1 > ROOM.x1 + 1e-9 || y0 < ROOM.y0 - 1e-9 || y1 > ROOM.y1 + 1e-9;
      const inBox = rects.some((r) => x0 < r.x1 - 1e-9 && x1 > r.x0 + 1e-9 && y0 < r.y1 - 1e-9 && y1 > r.y0 + 1e-9);
      g[j * NX + i] = outside || inBox ? 1 : 0;
    }
  }
  return g;
}

/**
 * Add one scan to a log-odds grid. Cells the beam passes through get `L_FREE × weight`, the cell it
 * ends in gets `L_OCC × weight`, and everything is clamped to [L_MIN, L_MAX]. A beam with no echo
 * marks its whole length free and nothing occupied.
 */
export function integrateScan(grid: Float32Array, pose: Pose, beams: Beam[], weight = 1) {
  const [ci, cj] = cellOf(pose.x, pose.y);
  const lf = L_FREE * weight;
  const lo = L_OCC * weight;
  for (const b of beams) {
    const e = beamEnd(pose, b);
    const [ei, ej] = cellOf(e.x, e.y);
    const cells = bresenham(ci, cj, ei, ej);
    const last = b.hit ? cells.length - 1 : cells.length;
    for (let k = 0; k < cells.length; k++) {
      const [i, j] = cells[k];
      if (i < 0 || j < 0 || i >= NX || j >= NY) continue;
      const idx = j * NX + i;
      const v = grid[idx] + (k < last ? lf : lo);
      grid[idx] = Math.min(L_MAX, Math.max(L_MIN, v));
    }
  }
}

/** Probability thresholds for calling a cell free or occupied. */
export const P_FREE_BELOW = 0.35;
export const P_OCC_ABOVE = 0.65;

/** −1 unknown, 0 free, 1 occupied. */
export function classify(l: number) {
  const p = prob(l);
  return p >= P_OCC_ABOVE ? 1 : p <= P_FREE_BELOW ? 0 : -1;
}

/** How the grid compares with the truth. */
export function gridStats(grid: Float32Array, truth: Uint8Array) {
  let known = 0;
  let wrong = 0;
  for (let k = 0; k < grid.length; k++) {
    const c = classify(grid[k]);
    if (c === -1) continue;
    known++;
    if (c !== truth[k]) wrong++;
  }
  return { known, wrong, total: grid.length };
}

/* ───────────── Paths ───────────── */

/** Chaikin corner cutting: smooths a polyline while keeping its ends. */
export function chaikin(pts: Vec[], rounds = 3) {
  let p = pts;
  for (let r = 0; r < rounds; r++) {
    const q: Vec[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i];
      const b = p[i + 1];
      q.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
      q.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

/** Resample a polyline every `ds` metres into poses (heading along the path). */
export function resample(pts: Vec[], ds: number): Pose[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = cum[cum.length - 1];
  const out: Pose[] = [];
  let seg = 0;
  for (let s = 0; s <= total + 1e-9; s += ds) {
    while (seg < pts.length - 2 && cum[seg + 1] < s) seg++;
    const a = pts[seg];
    const b = pts[seg + 1];
    const t = (s - cum[seg]) / Math.max(1e-9, cum[seg + 1] - cum[seg]);
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, theta: Math.atan2(b.y - a.y, b.x - a.x) });
  }
  return out;
}

/** The route the mapping robot drives through the room. */
export const BUILDER_ROUTE: Vec[] = chaikin(
  [
    { x: 0.8, y: 0.5 },
    { x: 0.7, y: 2.4 },
    { x: 2.8, y: 2.5 },
    { x: 3.3, y: 3.4 },
    { x: 4.7, y: 3.4 },
    { x: 5.0, y: 2.4 },
    { x: 5.0, y: 0.7 },
    { x: 7.3, y: 0.7 },
    { x: 7.3, y: 2.8 },
    { x: 6.0, y: 3.7 },
    { x: 4.5, y: 4.4 },
    { x: 3.0, y: 4.5 },
    { x: 0.6, y: 4.45 },
    { x: 0.5, y: 3.0 },
  ],
  3,
);

/* ───────────── SLAM: a loop round a block, with drifting odometry ───────────── */

export const SLAM_ROOM: Rect = { x0: 0, y0: 0, x1: 8, y1: 5 };
export const SLAM_BLOCKS: Rect[] = [
  { x0: 2.0, y0: 1.6, x1: 6.0, y1: 3.4 }, // the block in the middle
  { x0: 0, y0: 2.2, x1: 0.35, y1: 2.9 }, // pillar on the left wall
  { x0: 3.5, y0: 0, x1: 4.5, y1: 0.35 }, // cabinet on the bottom wall
  { x0: 6.8, y0: 4.45, x1: 8, y1: 5 }, // corner shelf
  { x0: 1.2, y0: 4.6, x1: 2.3, y1: 5 }, // bench on the top wall
];
export const SLAM_SEGS: Segment[] = [...rectSegments(SLAM_ROOM), ...SLAM_BLOCKS.flatMap(rectSegments)];

/** A rounded-rectangle loop round the block, counter-clockwise, starting on the bottom side heading +x. */
function loopPath(): Vec[] {
  const x0 = 1.0, x1 = 7.0, y0 = 0.8, y1 = 4.2, r = 0.7;
  const pts: Vec[] = [];
  const arc = (cx: number, cy: number, a0: number) => {
    for (let k = 1; k <= 12; k++) {
      const a = a0 + (k / 12) * (Math.PI / 2);
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
  };
  pts.push({ x: 2.6, y: y0 });
  pts.push({ x: x1 - r, y: y0 });
  arc(x1 - r, y0 + r, -Math.PI / 2);
  pts.push({ x: x1, y: y1 - r });
  arc(x1 - r, y1 - r, 0);
  pts.push({ x: x0 + r, y: y1 });
  arc(x0 + r, y1 - r, Math.PI / 2);
  pts.push({ x: x0, y: y0 + r });
  arc(x0 + r, y0 + r, Math.PI);
  pts.push({ x: 2.6, y: y0 });
  return pts;
}

export const SLAM_STEP = 0.02; // metres per integration step
export const SLAM_SCAN_EVERY = 15; // a scan every 0.3 m
export const SLAM_BEAMS = 90;
export const SLAM_MAX_RANGE = 5;

export type SlamRun = {
  truth: Pose[];
  odom: Pose[];
  /** Indices (into truth/odom) where a scan was taken. */
  scanAt: number[];
  /** Beam end points in the robot frame for each scan (only beams that hit). */
  local: Vec[][];
};

/**
 * Drive one lap. The true motion follows the path exactly; odometry over-counts turns and drifts a
 * little each step (seeded), and its pose is integrated from those readings (dead reckoning).
 */
export function slamRun(drift: number, seed = 5): SlamRun {
  const truth = resample(loopPath(), SLAM_STEP);
  // make the last pose land exactly on the first (a closed loop)
  truth[truth.length - 1] = { ...truth[0], theta: truth[0].theta };
  for (let i = 1; i < truth.length - 1; i++) {
    const a = truth[i - 1];
    const b = truth[i + 1];
    truth[i] = { ...truth[i], theta: Math.atan2(b.y - a.y, b.x - a.x) };
  }
  truth[0] = { ...truth[0], theta: 0 };
  truth[truth.length - 1] = { ...truth[truth.length - 1], theta: 0 };
  const src = noiseSource(seed);
  const odom: Pose[] = [{ ...truth[0] }];
  for (let i = 1; i < truth.length; i++) {
    const a = truth[i - 1];
    const b = truth[i];
    const dsTrue = Math.hypot(b.x - a.x, b.y - a.y);
    const dthTrue = wrapAngle(b.theta - a.theta);
    // the robot's wheel odometry: a few percent off on distance and turning, plus a slow heading creep
    const ds = dsTrue * (1 + drift * src.normal(0.02));
    const dth = dthTrue + drift * (0.02 * dsTrue + src.normal(0.0006));
    const p = odom[i - 1];
    const mid = p.theta + dth / 2;
    odom.push({ x: p.x + ds * Math.cos(mid), y: p.y + ds * Math.sin(mid), theta: p.theta + dth });
  }
  const scanAt: number[] = [];
  for (let i = 0; i < truth.length; i += SLAM_SCAN_EVERY) scanAt.push(i);
  if (scanAt[scanAt.length - 1] !== truth.length - 1) scanAt.push(truth.length - 1);
  const noise = noiseSource(seed + 100);
  const local = scanAt.map((k) => {
    const pose = truth[k];
    const pts: Vec[] = [];
    for (const a of beamAngles(SLAM_BEAMS)) {
      const r = castRay(pose, pose.theta + a, SLAM_SEGS, Infinity);
      const e = noise.normal(0.015);
      if (r > SLAM_MAX_RANGE) continue;
      pts.push({ x: (r + e) * Math.cos(a), y: (r + e) * Math.sin(a) });
    }
    return pts;
  });
  return { truth, odom, scanAt, local };
}

/**
 * Close the loop: the robot recognises its start, so it knows how wrong its final pose is.
 * Spread that error evenly along the path: first the heading error, then (after re-chaining the
 * odometry with the corrected headings) the position error. Pose k of n moves by k/n of each.
 */
export function closeLoop(odom: Pose[], trueEnd: Pose): Pose[] {
  const n = odom.length - 1;
  const eth = wrapAngle(odom[n].theta - trueEnd.theta);
  const out: Pose[] = [{ ...odom[0] }];
  for (let k = 1; k <= n; k++) {
    const a = odom[k - 1];
    const b = odom[k];
    // this step's motion, as odometry measured it, in the robot's own frame
    const c = Math.cos(a.theta);
    const s = Math.sin(a.theta);
    const dx = c * (b.x - a.x) + s * (b.y - a.y);
    const dy = -s * (b.x - a.x) + c * (b.y - a.y);
    const prev = out[k - 1];
    const th = a.theta - ((k - 1) / n) * eth;
    out.push({
      x: prev.x + Math.cos(th) * dx - Math.sin(th) * dy,
      y: prev.y + Math.sin(th) * dx + Math.cos(th) * dy,
      theta: b.theta - (k / n) * eth,
    });
  }
  const ex = out[n].x - trueEnd.x;
  const ey = out[n].y - trueEnd.y;
  return out.map((p, k) => ({ x: p.x - (k / n) * ex, y: p.y - (k / n) * ey, theta: p.theta }));
}

/** Where a robot-frame point lands in the world if the robot is at `pose`. */
export function place(pose: Pose, p: Vec): Vec {
  const c = Math.cos(pose.theta);
  const s = Math.sin(pose.theta);
  return { x: pose.x + c * p.x - s * p.y, y: pose.y + s * p.x + c * p.y };
}

/** Mean distance between scan points placed with `poses` and where they really are (placed with the truth). */
export function mapBlur(run: SlamRun, poses: Pose[]) {
  let sum = 0;
  let n = 0;
  run.scanAt.forEach((k, s) => {
    for (const p of run.local[s]) {
      const a = place(poses[k], p);
      const b = place(run.truth[k], p);
      sum += Math.hypot(a.x - b.x, a.y - b.y);
      n++;
    }
  });
  return n ? sum / n : 0;
}

/* ───────────── Drawing a grid ───────────── */

/**
 * How much ink to put in a cell of probability p. Unknown (0.5) is a light grey, free fades into
 * the paper and occupied fills in with ink, like a printed map.
 */
export function inkShade(p: number) {
  return p < 0.5 ? 0.2 * Math.pow(p / 0.5, 1.5) : 0.2 + 0.75 * ((p - 0.5) / 0.5);
}

/** The mapping robot's poses, one every 0.25 m along its route, and their (noisy) scans. */
export const BUILDER_SPACING = 0.25;
export const BUILDER_BEAMS = 120;
export const BUILDER_MAX_RANGE = 6;
let builderCache: { poses: Pose[]; scans: Beam[][] } | null = null;
export function builderData() {
  if (!builderCache) {
    const poses = resample(BUILDER_ROUTE, BUILDER_SPACING);
    const scans = poses.map((p, k) => scan(p, { n: BUILDER_BEAMS, maxRange: BUILDER_MAX_RANGE, noise: 0.02, seed: 11 + k }));
    builderCache = { poses, scans };
  }
  return builderCache;
}

/**
 * Run-length encode a grid into one SVG path per shade level, so thousands of cells cost a few
 * DOM nodes. `level(k)` returns an integer shade level for cell k (or −1 to skip it).
 */
export function gridPaths(
  nx: number,
  ny: number,
  level: (k: number) => number,
  levels: number,
  px: (i: number) => number,
  py: (j: number) => number,
) {
  const d: string[][] = Array.from({ length: levels }, () => []);
  for (let j = 0; j < ny; j++) {
    const top = py(j + 1);
    const h = py(j) - top;
    let i = 0;
    while (i < nx) {
      const lv = level(j * nx + i);
      let e = i + 1;
      while (e < nx && level(j * nx + e) === lv) e++;
      if (lv >= 0) d[lv].push(`M${px(i).toFixed(2)} ${top.toFixed(2)}H${px(e).toFixed(2)}V${(top + h).toFixed(2)}H${px(i).toFixed(2)}Z`);
      i = e;
    }
  }
  return d.map((parts) => parts.join(""));
}
