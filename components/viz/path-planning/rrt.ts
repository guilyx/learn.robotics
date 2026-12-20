/**
 * Sampling-based planning maths for the visuals: RRT in a 2D room with rectangular obstacles,
 * shortcut smoothing, and collision checks for a two-link arm (configuration space).
 * World units are metres with y up; angles are radians.
 */

import { rng } from "@/lib/data";
import type { Rect, Vec } from "@/lib/sim";

export const ROOM = { w: 10, h: 6 };
export const OBSTACLES: Rect[] = [
  { x0: 2.4, y0: 0, x1: 3.0, y1: 4.0 },
  { x0: 5.2, y0: 2.0, x1: 5.8, y1: 6.0 },
  { x0: 7.4, y0: 0.0, x1: 8.0, y1: 2.6 },
  { x0: 7.4, y0: 3.8, x1: 10.0, y1: 4.3 },
];
export const START: Vec = { x: 0.8, y: 0.8 };
export const GOAL: Vec = { x: 9.0, y: 5.2 };
export const GOAL_R = 0.4;

/** Does the segment a→b touch the rectangle? (Slab test, with the segment as a parameter t in [0, 1].) */
export function segmentHitsRect(a: Vec, b: Vec, r: Rect) {
  let t0 = 0;
  let t1 = 1;
  const d = { x: b.x - a.x, y: b.y - a.y };
  for (const [p, dp, lo, hi] of [
    [a.x, d.x, r.x0, r.x1],
    [a.y, d.y, r.y0, r.y1],
  ] as const) {
    if (Math.abs(dp) < 1e-12) {
      if (p < lo || p > hi) return false;
      continue;
    }
    let ta = (lo - p) / dp;
    let tb = (hi - p) / dp;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

export function segmentFree(a: Vec, b: Vec, obstacles: Rect[] = OBSTACLES) {
  if (b.x < 0 || b.x > ROOM.w || b.y < 0 || b.y > ROOM.h) return false;
  return !obstacles.some((r) => segmentHitsRect(a, b, r));
}

export interface RRTNode {
  p: Vec;
  parent: number;
}

export interface RRTStep {
  sample: Vec;
  nearest: number;
  /** The new point, a step from the nearest node towards the sample. */
  next: Vec;
  /** Index of the node added this iteration, or −1 if the step hit an obstacle. */
  added: number;
}

export interface RRTRun {
  nodes: RRTNode[];
  steps: RRTStep[];
  /** Iteration (1-based count) at which the goal was reached, or −1. */
  foundAt: number;
  /** Index of the goal node, or −1. */
  goalNode: number;
}

export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

export function steer(from: Vec, to: Vec, step: number): Vec {
  const d = dist(from, to);
  if (d <= step) return { ...to };
  return { x: from.x + ((to.x - from.x) * step) / d, y: from.y + ((to.y - from.y) * step) / d };
}

/**
 * Plain RRT: sample a random point in the room, extend the nearest node one step towards it
 * if that step is collision-free, and stop once a new node can see the goal from within one step.
 */
export function growRRT(step: number, seed = 3, maxIter = 3000): RRTRun {
  const rand = rng(seed);
  const nodes: RRTNode[] = [{ p: START, parent: -1 }];
  const steps: RRTStep[] = [];
  for (let it = 0; it < maxIter; it++) {
    const sample = { x: rand() * ROOM.w, y: rand() * ROOM.h };
    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const d = dist(nodes[i].p, sample);
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    const next = steer(nodes[nearest].p, sample, step);
    let added = -1;
    if (segmentFree(nodes[nearest].p, next)) {
      nodes.push({ p: next, parent: nearest });
      added = nodes.length - 1;
    }
    steps.push({ sample, nearest, next, added });
    if (added >= 0 && dist(next, GOAL) <= Math.max(step, GOAL_R) && segmentFree(next, GOAL)) {
      nodes.push({ p: GOAL, parent: added });
      return { nodes, steps, foundAt: it + 1, goalNode: nodes.length - 1 };
    }
  }
  return { nodes, steps, foundAt: -1, goalNode: -1 };
}

export function treePath(nodes: RRTNode[], end: number): Vec[] {
  const out: Vec[] = [];
  for (let i = end; i >= 0; i = nodes[i].parent) out.push(nodes[i].p);
  return out.reverse();
}

export const pathLength = (pts: Vec[]) => pts.slice(1).reduce((s, p, i) => s + dist(pts[i], p), 0);

/** Shortcut smoothing: from each waypoint, jump to the furthest later waypoint you can see. */
export function shortcut(pts: Vec[], free: (a: Vec, b: Vec) => boolean = segmentFree): Vec[] {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !free(pts[i], pts[j])) j--;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

/* ───────────── a two-link arm, for configuration space ───────────── */

export const ARM = { l1: 1.0, l2: 0.8, half: 0.05 };

export function armJoints(t1: number, t2: number) {
  const elbow = { x: ARM.l1 * Math.cos(t1), y: ARM.l1 * Math.sin(t1) };
  const hand = { x: elbow.x + ARM.l2 * Math.cos(t1 + t2), y: elbow.y + ARM.l2 * Math.sin(t1 + t2) };
  return { base: { x: 0, y: 0 }, elbow, hand };
}

function segPointDist(a: Vec, b: Vec, p: Vec) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

export type Circle = { x: number; y: number; r: number };

export function armHits(t1: number, t2: number, obstacles: Circle[]) {
  const { base, elbow, hand } = armJoints(t1, t2);
  return obstacles.some(
    (o) => segPointDist(base, elbow, o) < o.r + ARM.half || segPointDist(elbow, hand, o) < o.r + ARM.half,
  );
}

/** Collision map over θ1 × θ2 in [−π, π)², n × n cells; row 0 is the largest θ2 (drawn at the top). */
export function cspaceGrid(obstacles: Circle[], n: number) {
  const hit = new Uint8Array(n * n);
  for (let row = 0; row < n; row++) {
    const t2 = Math.PI - ((row + 0.5) * 2 * Math.PI) / n;
    for (let col = 0; col < n; col++) {
      const t1 = -Math.PI + ((col + 0.5) * 2 * Math.PI) / n;
      hit[row * n + col] = armHits(t1, t2, obstacles) ? 1 : 0;
    }
  }
  return hit;
}
