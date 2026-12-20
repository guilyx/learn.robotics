/**
 * Small 2D robotics toolkit shared by visuals: poses, angles, walls and ray casting.
 * World units are metres, angles are radians, y points up (flip it when drawing to SVG/canvas).
 */

export type Vec = { x: number; y: number };
export type Pose = { x: number; y: number; theta: number };
export type Segment = { a: Vec; b: Vec };
export type Rect = { x0: number; y0: number; x1: number; y1: number };

export const TAU = Math.PI * 2;
export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;

/** Wrap an angle to (−π, π]. */
export function wrapAngle(a: number) {
  let x = (a + Math.PI) % TAU;
  if (x < 0) x += TAU;
  return x - Math.PI;
}

/** Rotate a vector by an angle. */
export const rotate = (v: Vec, a: number): Vec => ({
  x: v.x * Math.cos(a) - v.y * Math.sin(a),
  y: v.x * Math.sin(a) + v.y * Math.cos(a),
});

/** A point given in the robot's frame, expressed in the world frame. */
export function toWorld(pose: Pose, p: Vec): Vec {
  const r = rotate(p, pose.theta);
  return { x: pose.x + r.x, y: pose.y + r.y };
}

/** A world point expressed in the robot's frame. */
export function toRobot(pose: Pose, p: Vec): Vec {
  return rotate({ x: p.x - pose.x, y: p.y - pose.y }, -pose.theta);
}

/** The four edges of an axis-aligned rectangle. */
export function rectSegments(r: Rect): Segment[] {
  const p = [
    { x: r.x0, y: r.y0 },
    { x: r.x1, y: r.y0 },
    { x: r.x1, y: r.y1 },
    { x: r.x0, y: r.y1 },
  ];
  return p.map((a, i) => ({ a, b: p[(i + 1) % 4] }));
}

export const inRect = (p: Vec, r: Rect, pad = 0) =>
  p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;

/**
 * Distance along a ray from `o` at angle `a` to the nearest segment, or `max` if nothing is hit.
 * Classic ray–segment intersection; fast enough for thousands of rays per frame.
 */
export function castRay(o: Vec, a: number, segs: Segment[], max = Infinity) {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  let best = max;
  for (const s of segs) {
    const ex = s.b.x - s.a.x;
    const ey = s.b.y - s.a.y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const fx = s.a.x - o.x;
    const fy = s.a.y - o.y;
    const t = (fx * ey - fy * ex) / den;
    const u = (fx * dy - fy * dx) / den;
    if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}
