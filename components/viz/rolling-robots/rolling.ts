/**
 * Maths shared by the rolling-robots visuals: car geometry and the bicycle model, mecanum
 * mixing, skid-steer slip and a two-wheeled balancing robot.
 * World units are metres and seconds, angles are radians counter-clockwise from +x, y up.
 * Robot (body) frame: x forward, y to the left.
 */

export type XY = { x: number; y: number };
export type Pose = { x: number; y: number; theta: number };

export const rad = (d: number) => (d * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;

/* ───────────── The car (same numbers as the project) ───────────── */

export const CAR = {
  L: 2.6, // wheelbase: rear axle to front axle
  width: 1.8,
  rear: 0.8, // rear bumper behind the rear axle
  front: 1.0, // front bumper ahead of the front axle
  track: 1.55, // distance between the left and right wheel centres
  wheelLen: 0.66,
  wheelW: 0.24,
  deltaMax: rad(35),
};

/** One step of the kinematic bicycle model. The pose is the middle of the rear axle. */
export function bicycleStep(p: Pose, v: number, delta: number, L: number, dt: number): Pose {
  return {
    x: p.x + v * Math.cos(p.theta) * dt,
    y: p.y + v * Math.sin(p.theta) * dt,
    theta: p.theta + ((v * Math.tan(delta)) / L) * dt,
  };
}

/** Signed turning radius of the rear axle centre (positive: turning left). Infinity when straight. */
export function turnRadius(delta: number, L: number) {
  return Math.abs(delta) < 1e-6 ? Infinity : L / Math.tan(delta);
}

/** Ackermann angles of the left and right front wheels for a bicycle steering angle delta. */
export function ackermann(delta: number, L: number, track: number) {
  if (Math.abs(delta) < 1e-6) return { left: 0, right: 0 };
  const R = turnRadius(delta, L);
  return { left: Math.atan(L / (R - track / 2)), right: Math.atan(L / (R + track / 2)) };
}

/** A point in the body frame, expressed in the world. */
export function bodyToWorld(p: Pose, q: XY): XY {
  const c = Math.cos(p.theta);
  const s = Math.sin(p.theta);
  return { x: p.x + c * q.x - s * q.y, y: p.y + s * q.x + c * q.y };
}

/** The car's four corners in the world: rear-right, front-right, front-left, rear-left. */
export function carCorners(p: Pose, car = CAR): XY[] {
  const w = car.width / 2;
  return [
    { x: -car.rear, y: -w },
    { x: car.L + car.front, y: -w },
    { x: car.L + car.front, y: w },
    { x: -car.rear, y: w },
  ].map((q) => bodyToWorld(p, q));
}

/** Separating-axis test for two convex polygons. True if they overlap. */
export function polygonsOverlap(a: XY[], b: XY[]) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const ax = { x: -(q.y - p.y), y: q.x - p.x };
      let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
      for (const v of a) {
        const d = v.x * ax.x + v.y * ax.y;
        aMin = Math.min(aMin, d);
        aMax = Math.max(aMax, d);
      }
      for (const v of b) {
        const d = v.x * ax.x + v.y * ax.y;
        bMin = Math.min(bMin, d);
        bMax = Math.max(bMax, d);
      }
      if (aMax < bMin || bMax < aMin) return false;
    }
  }
  return true;
}

export type Box = { x0: number; y0: number; x1: number; y1: number };
export const boxPoly = (b: Box): XY[] => [
  { x: b.x0, y: b.y0 },
  { x: b.x1, y: b.y0 },
  { x: b.x1, y: b.y1 },
  { x: b.x0, y: b.y1 },
];

/** The parking scene used by the "try to park" visual and the project. Kerb along y = 0. */
export const STREET = {
  carA: { x0: 2.0, y0: 0.2, x1: 6.4, y1: 2.0 } as Box, // parked behind the space
  carB: { x0: 13.4, y0: 0.2, x1: 17.8, y1: 2.0 } as Box, // parked in front of it
  space: { x0: 6.4, y0: 0, x1: 13.4, y1: 2.2 } as Box,
  start: { x: 13.25, y: 3.5, theta: 0 } as Pose,
};

/* ───────────── Mecanum and skid steer ───────────── */

export const MEC = { r: 0.05, lx: 0.2, ly: 0.15 };

/** Wheel order: front-left, front-right, rear-left, rear-right. `s` sets the roller direction. */
export const MEC_WHEELS = [
  { name: "FL", x: MEC.lx, y: MEC.ly, s: -1 },
  { name: "FR", x: MEC.lx, y: -MEC.ly, s: 1 },
  { name: "RL", x: -MEC.lx, y: MEC.ly, s: 1 },
  { name: "RR", x: -MEC.lx, y: -MEC.ly, s: -1 },
] as const;

/**
 * Wheel spin speeds (rad/s, positive rolls the robot forward) for a body velocity
 * (vx forward, vy left, omega counter-clockwise), rollers in the usual "X" layout.
 */
export function mecanumWheelSpeeds(vx: number, vy: number, omega: number, m = MEC) {
  const k = m.lx + m.ly;
  return [(vx - vy - k * omega) / m.r, (vx + vy + k * omega) / m.r, (vx + vy - k * omega) / m.r, (vx - vy + k * omega) / m.r];
}

/** Contact-point velocity of a wheel at body position (wx, wy): forward part and sideways part. */
export function contactVelocity(vx: number, vy: number, omega: number, wx: number, wy: number) {
  return { x: vx - omega * wy, y: vy + omega * wx };
}

/* ───────────── Balancing robot ───────────── */

export const G = 9.81;

export const BOT = {
  l: 0.5, // axle to centre of mass, m
  wheelR: 0.1,
  aMax: 8, // the motors' strongest acceleration, m/s²
  vMax: 3, // top wheel speed, m/s
};

export type BalState = { x: number; v: number; th: number; w: number };

/**
 * One semi-implicit Euler step of an inverted pendulum on wheels whose base acceleration `a`
 * we command: l·θ̈ = g·sin θ − a·cos θ, ẍ = a. θ > 0 means leaning forward (towards +x).
 * Returns the new state and the acceleration actually applied (after motor limits).
 */
export function balanceStep(s: BalState, aCmd: number, dt: number, disturb = 0, bot = BOT) {
  let a = Math.max(-bot.aMax, Math.min(bot.aMax, aCmd));
  if ((s.v >= bot.vMax && a > 0) || (s.v <= -bot.vMax && a < 0)) a = 0;
  const alpha = (G * Math.sin(s.th) - a * Math.cos(s.th)) / bot.l + disturb;
  const w = s.w + alpha * dt;
  const th = s.th + w * dt;
  const v = s.v + a * dt;
  const x = s.x + v * dt;
  return { s: { x, v, th, w }, a };
}

/**
 * Full-state feedback gains a = −(k1·(x − target) + k2·v + k3·θ + k4·ω) that put all four
 * closed-loop poles of the linearised robot at s = −p.
 */
export function placeGains(p: number, l = BOT.l) {
  const c3 = 4 * p, c2 = 6 * p * p, c1 = 4 * p ** 3, c0 = p ** 4;
  const k1 = (-c0 * l) / G;
  const k2 = (-c1 * l) / G;
  const k4 = l * (k2 - c3);
  const k3 = l * (k1 - c2) - G;
  return { k1, k2, k3, k4 };
}

/** Drive to `target` metres with the pole-placement controller. Fixed dt, no noise. */
export function leanToGo(p: number, target = 1, T = 5, dt = 1 / 240) {
  const k = placeGains(p);
  let s: BalState = { x: 0, v: 0, th: 0, w: 0 };
  const out: { t: number; x: number; th: number; a: number }[] = [{ t: 0, x: 0, th: 0, a: 0 }];
  const n = Math.round(T / dt);
  for (let i = 1; i <= n; i++) {
    const cmd = -(k.k1 * (s.x - target) + k.k2 * s.v + k.k3 * s.th + k.k4 * s.w);
    const r = balanceStep(s, cmd, dt);
    s = r.s;
    out.push({ t: i * dt, x: s.x, th: s.th, a: r.a });
  }
  return out;
}

/** SVG path through world points using two scales. */
export function pathD(pts: XY[], X: (v: number) => number, Y: (v: number) => number) {
  return pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" ");
}
