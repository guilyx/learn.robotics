/**
 * Shared maths for the "Robot vision" visuals: pinhole projection, stereo depth,
 * robust line fitting (least squares and RANSAC), and box overlap for detectors.
 * Plain functions, no React, so lesson numbers can be checked from a script.
 */
import { noiseSource } from "@/lib/data";

export type Pt = { x: number; y: number };

/* ───────────── Pinhole camera ───────────── */

/** Pixel coordinate along one image axis: f·X/Z + c. */
export const projectAxis = (X: number, Z: number, f: number, c: number) => (f * X) / Z + c;

/** Full field of view (radians) across `size` pixels at focal length f. */
export const fov = (size: number, f: number) => 2 * Math.atan(size / 2 / f);

/* ───────────── Stereo ───────────── */

/** Depth from disparity: Z = f·B/d. */
export const depthFromDisparity = (d: number, f: number, B: number) => (d > 0 ? (f * B) / d : Infinity);

/* ───────────── Line fitting ───────────── */

export type Line = { m: number; b: number }; // y = m·x + b

export const lineY = (l: Line, x: number) => l.m * x + l.b;

/** Ordinary least squares, minimising vertical squared error. */
export function leastSquares(pts: Pt[]): Line {
  const n = pts.length;
  if (n < 2) return { m: 0, b: n ? pts[0].y : 0 };
  let sx = 0, sy = 0;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0, sxy = 0;
  for (const p of pts) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  const m = sxx > 1e-12 ? sxy / sxx : 0;
  return { m, b: my - m * mx };
}

/** The line through two points, or null if they're stacked vertically. */
export function lineThrough(p: Pt, q: Pt): Line | null {
  if (Math.abs(q.x - p.x) < 1e-6) return null;
  const m = (q.y - p.y) / (q.x - p.x);
  return { m, b: p.y - m * p.x };
}

export const inliersOf = (pts: Pt[], l: Line, threshold: number) =>
  pts.map((p) => Math.abs(p.y - lineY(l, p.x)) < threshold);

export type RansacTry = { i: number; j: number; line: Line | null; count: number };

/** Every try of a seeded RANSAC run, so a visual can step through them. */
export function ransacTries(pts: Pt[], iters: number, threshold: number, seed = 3): RansacTry[] {
  const r = noiseSource(seed);
  const out: RansacTry[] = [];
  for (let k = 0; k < iters; k++) {
    const i = Math.floor(r.rand() * pts.length);
    let j = Math.floor(r.rand() * (pts.length - 1));
    if (j >= i) j++;
    const line = lineThrough(pts[i], pts[j]);
    const count = line ? inliersOf(pts, line, threshold).filter(Boolean).length : 0;
    out.push({ i, j, line, count });
  }
  return out;
}

/** Run RANSAC, keep the best try, then refit on its inliers. */
export function ransacLine(pts: Pt[], iters: number, threshold: number, seed = 3) {
  const tries = ransacTries(pts, iters, threshold, seed);
  let best = tries[0];
  for (const t of tries) if (t.count > best.count) best = t;
  const inl = best.line ? inliersOf(pts, best.line, threshold) : pts.map(() => false);
  const refit = leastSquares(pts.filter((_, k) => inl[k]));
  return { best, line: refit, inliers: inliersOf(pts, refit, threshold) };
}

/* ───────────── A side view of a floor with boxes on it ───────────── */

export type FloorPoint = Pt & { floor: boolean };

/** Boxes in the side view: from x0 to x1 (m ahead), top at height h. */
export const FLOOR_BOXES = [
  { x0: 1.5, x1: 2.0, h: 0.35 },
  { x0: 3.0, x1: 3.7, h: 0.55 },
];

/**
 * Depth-camera points in a side slice: n points, a fraction of them on two boxes and a
 * little clutter, the rest on the floor (height 0) with 1 cm of noise. Seeded.
 * The same seed gives the same floor points whatever the outlier fraction, so sliding
 * only swaps floor points for clutter.
 */
export function floorScene(outlierFrac: number, n = 60, seed = 11): FloorPoint[] {
  const nOut = Math.round(n * outlierFrac);
  const nFloor = n - nOut;
  const r = noiseSource(seed);
  const floor: FloorPoint[] = [];
  while (floor.length < n) {
    const x = r.uniform(0.4, 4.8);
    if (FLOOR_BOXES.some((b) => x > b.x0 - 0.05 && x < b.x1 + 0.05)) continue;
    floor.push({ x, y: r.normal(0.01), floor: true });
  }
  const r2 = noiseSource(seed + 100);
  const clutter: FloorPoint[] = [];
  for (let k = 0; k < n; k++) {
    const b = FLOOR_BOXES[k % 2];
    const kind = Math.floor(k / 2) % 5; // 0-1: front face, 2-3: top, 4: anything
    let p: Pt;
    if (kind <= 1) p = { x: b.x0 + r2.normal(0.01), y: r2.uniform(0.04, b.h) };
    else if (kind <= 3) p = { x: r2.uniform(b.x0, b.x1), y: b.h + r2.normal(0.01) };
    else p = { x: r2.uniform(0.5, 4.8), y: r2.uniform(0.1, 0.8) };
    clutter.push({ ...p, floor: false });
  }
  return [...floor.slice(0, nFloor), ...clutter.slice(0, nOut)];
}

/** Iterations so that, with probability p, at least one sample of size s is all inliers. */
export const ransacIterations = (inlierFrac: number, s: number, p = 0.99) =>
  Math.ceil(Math.log(1 - p) / Math.log(1 - inlierFrac ** s));

/* ───────────── Boxes: IoU and non-maximum suppression ───────────── */

export type Box = { x0: number; y0: number; x1: number; y1: number };

export const area = (b: Box) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);

export function intersection(a: Box, b: Box): Box | null {
  const r = { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) };
  return r.x1 > r.x0 && r.y1 > r.y0 ? r : null;
}

export function iou(a: Box, b: Box) {
  const i = intersection(a, b);
  const inter = i ? area(i) : 0;
  const union = area(a) + area(b) - inter;
  return union > 0 ? inter / union : 0;
}

/** Greedy NMS within each class. Returns the indices kept, most confident first. */
export function nms<T extends Box & { score: number; label: string }>(dets: T[], threshold = 0.5) {
  const order = dets.map((_, k) => k).sort((p, q) => dets[q].score - dets[p].score);
  const keep: number[] = [];
  for (const k of order) {
    if (keep.every((j) => dets[j].label !== dets[k].label || iou(dets[j], dets[k]) <= threshold)) keep.push(k);
  }
  return keep;
}

/* ───────────── A drawn scene for the detector ───────────── */

export type Det = Box & { label: string; score: number };

/** What is really in the picture (pixel boxes in a 560 × 320 image). */
export const SCENE_TRUTH: (Box & { label: string })[] = [
  { label: "person", x0: 148, y0: 76, x1: 210, y1: 288 },
  { label: "chair", x0: 248, y0: 138, x1: 326, y1: 292 },
  { label: "plant", x0: 348, y0: 172, x1: 412, y1: 292 },
  { label: "box", x0: 426, y0: 206, x1: 532, y1: 298 },
];

/** Everything the (pretend) detector proposed, before any threshold or NMS. */
export const SCENE_DETS: Det[] = [
  { label: "person", score: 0.93, x0: 150, y0: 78, x1: 208, y1: 286 },
  { label: "box", score: 0.88, x0: 428, y0: 208, x1: 530, y1: 296 },
  { label: "person", score: 0.86, x0: 142, y0: 70, x1: 214, y1: 280 },
  { label: "chair", score: 0.81, x0: 250, y0: 140, x1: 324, y1: 290 },
  { label: "chair", score: 0.7, x0: 244, y0: 150, x1: 330, y1: 296 },
  { label: "person", score: 0.62, x0: 156, y0: 96, x1: 222, y1: 296 },
  { label: "box", score: 0.57, x0: 436, y0: 196, x1: 540, y1: 300 },
  { label: "person", score: 0.52, x0: 44, y0: 40, x1: 108, y1: 132 }, // the poster
  { label: "chair", score: 0.45, x0: 256, y0: 168, x1: 330, y1: 294 },
  { label: "plant", score: 0.41, x0: 350, y0: 174, x1: 410, y1: 290 },
  { label: "person", score: 0.34, x0: 150, y0: 76, x1: 210, y1: 176 }, // just the top half
  { label: "dog", score: 0.31, x0: 440, y0: 250, x1: 500, y1: 300 },
  { label: "plant", score: 0.27, x0: 356, y0: 200, x1: 404, y1: 292 },
  { label: "chair", score: 0.22, x0: 352, y0: 210, x1: 412, y1: 292 },
];

/** Score a set of kept detections against the truth: matched objects, duplicates, false alarms. */
export function scoreDetections(kept: Det[], truth = SCENE_TRUTH, minIou = 0.5) {
  const matched = new Set<number>();
  const kind: ("found" | "duplicate" | "false")[] = [];
  for (const d of [...kept].sort((p, q) => q.score - p.score)) {
    let hit = -1;
    truth.forEach((t, k) => {
      if (t.label === d.label && iou(t, d) >= minIou && (hit < 0 || iou(t, d) > iou(truth[hit], d))) hit = k;
    });
    if (hit < 0) kind.push("false");
    else if (matched.has(hit)) kind.push("duplicate");
    else {
      matched.add(hit);
      kind.push("found");
    }
  }
  return {
    found: matched.size,
    duplicates: kind.filter((k) => k === "duplicate").length,
    falseAlarms: kind.filter((k) => k === "false").length,
  };
}
