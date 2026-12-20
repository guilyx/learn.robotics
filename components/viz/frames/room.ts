/**
 * The room from the "Lidar to world" project, shared by its visual. It matches the Python setup:
 * an 8 m × 5 m room with a partition wall, a cabinet and a pillar, a lidar mounted 0.2 m ahead of
 * the robot's centre and turned 90°, and 180 beams one every 2°.
 */

import { noiseSource } from "@/lib/data";
import { castRay, rad, rectSegments, type Pose, type Rect, type Segment, type Vec } from "@/lib/sim";
import { apply, makeT, mul } from "./maths";

export const ROOM = { w: 8, h: 5 };
export const CABINET: Rect = { x0: 1.2, y0: 3.4, x1: 2.4, y1: 4.2 };
export const PILLAR: Rect = { x0: 6.2, y0: 1.0, x1: 6.8, y1: 1.6 };
export const PARTITION: Segment = { a: { x: 4.5, y: 5 }, b: { x: 4.5, y: 2.8 } };
export const WALLS: Segment[] = [
  ...rectSegments({ x0: 0, y0: 0, x1: ROOM.w, y1: ROOM.h }),
  PARTITION,
  ...rectSegments(CABINET),
  ...rectSegments(PILLAR),
];

export const POSE_A: Pose = { x: 2.0, y: 1.5, theta: rad(30) };
export const POSE_B: Pose = { x: 6.0, y: 3.4, theta: rad(117) };
export const MOUNT: Pose = { x: 0.2, y: 0, theta: rad(90) };
export const ANGLES = Array.from({ length: 180 }, (_, i) => rad(-180 + 2 * i));
const MAX_RANGE = 10;

/** Ranges for one scan from a robot pose (1 cm of seeded noise). */
export function scanFrom(pose: Pose, seed: number) {
  const T = mul(makeT(pose.x, pose.y, pose.theta), makeT(MOUNT.x, MOUNT.y, MOUNT.theta));
  const o = apply(T, { x: 0, y: 0 });
  const noise = noiseSource(seed);
  return ANGLES.map((a) => Math.min(castRay(o, pose.theta + MOUNT.theta + a, WALLS, MAX_RANGE), MAX_RANGE) + noise.normal(0.01));
}

/** Lidar ranges → world points, given the pose the robot believes it scanned from. */
export function toWorldPoints(ranges: number[], pose: Pose): Vec[] {
  const T = mul(makeT(pose.x, pose.y, pose.theta), makeT(MOUNT.x, MOUNT.y, MOUNT.theta));
  return ranges.map((r, i) => apply(T, { x: r * Math.cos(ANGLES[i]), y: r * Math.sin(ANGLES[i]) }));
}

/** Average distance from each point to its nearest neighbour in `ref`, in metres. */
export function misfit(points: Vec[], ref: Vec[]) {
  let sum = 0;
  for (const p of points) {
    let best = Infinity;
    for (const q of ref) {
      const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
      if (d < best) best = d;
    }
    sum += Math.sqrt(best);
  }
  return sum / points.length;
}
