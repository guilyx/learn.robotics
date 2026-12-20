/**
 * Behaviour cloning on a race-track loop. Pure maths, shared by the CloneDriver visual.
 *
 * The expert is a steering rule (a stand-in for a person with a joystick). We record what it
 * sees and does, then "clone" it with the simplest learner there is: k-nearest neighbours.
 * For whatever the clone sees now, it finds the k most similar recorded moments and averages
 * what the expert did in them.
 *
 * Observation: lateral offset d (m, + = left of the line), heading error psi (rad, + = turned
 * left of the line's direction) and curvature kappa (1/m) of the line at the nearest point.
 */

import { noiseSource } from "@/lib/data";
import { wrapAngle } from "@/lib/sim";

export const A = 3.2; // ellipse half-width (m)
export const B = 1.5; // ellipse half-height (m)
export const V = 0.8; // forward speed (m/s)
export const DT = 0.05; // s
export const HALF_WIDTH = 0.35; // m: further than this from the line = off the track
const K_D = 3.0; // expert: steering per metre of offset
const K_PSI = 3.0; // expert: steering per radian of heading error
const N = 720; // points on the centre line

export type Obs = { d: number; psi: number; kappa: number };
export type Pose = { x: number; y: number; theta: number };

/** Dense centre line, counter-clockwise, with heading and curvature at each point. */
export const LINE = Array.from({ length: N }, (_, i) => {
  const s = (i / N) * 2 * Math.PI;
  const x = A * Math.cos(s);
  const y = B * Math.sin(s);
  const dx = -A * Math.sin(s);
  const dy = B * Math.cos(s);
  const ddx = -A * Math.cos(s);
  const ddy = -B * Math.sin(s);
  const kappa = (dx * ddy - dy * ddx) / Math.pow(dx * dx + dy * dy, 1.5);
  return { x, y, heading: Math.atan2(dy, dx), kappa };
});

/** What the robot sees: its offset and heading relative to the nearest point of the line. */
export function observe(p: Pose, hint = -1): Obs & { i: number } {
  let best = Infinity;
  let bi = 0;
  const lo = hint < 0 ? 0 : hint - 40;
  const hi = hint < 0 ? N : hint + 40;
  for (let j = lo; j < hi; j++) {
    const i = ((j % N) + N) % N;
    const q = LINE[i];
    const dd = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
    if (dd < best) {
      best = dd;
      bi = i;
    }
  }
  const q = LINE[bi];
  const nx = -Math.sin(q.heading);
  const ny = Math.cos(q.heading);
  const d = (p.x - q.x) * nx + (p.y - q.y) * ny;
  return { d, psi: wrapAngle(p.theta - q.heading), kappa: q.kappa, i: bi };
}

/** The expert's steering rule: follow the bend, and steer back towards the line. */
export const expert = (o: Obs) => V * o.kappa - K_D * o.d - K_PSI * o.psi;

export type Sample = Obs & { omega: number };

export const advance = (p: Pose, omega: number): Pose => ({
  x: p.x + V * Math.cos(p.theta) * DT,
  y: p.y + V * Math.sin(p.theta) * DT,
  theta: wrapAngle(p.theta + omega * DT),
});

export function poseOnLine(i: number, d = 0, psi = 0): Pose {
  const q = LINE[((i % N) + N) % N];
  return { x: q.x - Math.sin(q.heading) * d, y: q.y + Math.cos(q.heading) * d, theta: q.heading + psi };
}

export type Demo = { path: Pose[]; samples: Sample[] };

/** Where the clone starts: the bottom of the loop, heading right. */
export const START_POSE = poseOnLine(N * 0.75);
export const SHOVE = -0.52; // rad: about 30°, clockwise (towards the outside of the loop)

/**
 * Record demonstrations. "laps": the expert drives two laps from the line with a slightly unsteady
 * hand. "recovery": short runs that start off the line (up to 0.3 m and 35°) and steer back.
 */
export function recordDemos(kind: "laps" | "recovery", seed = 3): Demo[] {
  const noise = noiseSource(seed);
  const demos: Demo[] = [];
  const run = (p0: Pose, steps: number, wobble: number) => {
    let p = p0;
    let hint = -1;
    const path: Pose[] = [p];
    const samples: Sample[] = [];
    for (let k = 0; k < steps; k++) {
      const o = observe(p, hint);
      hint = o.i;
      const omega = expert(o) + noise.normal(wobble);
      samples.push({ d: o.d, psi: o.psi, kappa: o.kappa, omega });
      p = advance(p, omega);
      path.push(p);
    }
    demos.push({ path, samples });
  };
  if (kind === "laps") {
    const lapSteps = Math.round(15.3 / V / DT); // one lap of the ellipse is about 15.3 m
    run(poseOnLine(0), 2 * lapSteps, 0.15);
  } else {
    for (let j = 0; j < 22; j++) {
      const i = Math.floor(noise.uniform(0, N));
      const d = noise.uniform(-0.3, 0.3);
      const psi = noise.uniform(-0.6, 0.6);
      run(poseOnLine(i, d, psi), 60, 0.15);
    }
  }
  return demos;
}

// Feature scales for "how similar are two moments?"
export const SD = 0.05;
export const SPSI = 0.1;
export const SK = 0.25;

/** The clone: average what the expert did in the k most similar recorded moments. */
export function makeClone(samples: Sample[], k = 5) {
  return (o: Obs) => {
    const best: { dist: number; omega: number }[] = [];
    for (const s of samples) {
      const dist = ((o.d - s.d) / SD) ** 2 + ((o.psi - s.psi) / SPSI) ** 2 + ((o.kappa - s.kappa) / SK) ** 2;
      if (best.length < k || dist < best[best.length - 1].dist) {
        best.push({ dist, omega: s.omega });
        best.sort((a, b) => a.dist - b.dist);
        if (best.length > k) best.pop();
      }
    }
    return best.reduce((a, b) => a + b.omega, 0) / best.length;
  };
}

export type Run = { path: (Pose & { d: number; psi: number; t: number })[]; offAt: number | null };

/**
 * Drive the clone. `wobble` adds a little random steering error every step (a bumpy floor, a
 * sticky wheel). `bumps` are times (s) at which someone shoves the robot round by 30°.
 */
export function driveClone(policy: (o: Obs) => number, opts: { seconds: number; wobble: number; bumps?: number[]; seed?: number }) {
  const noise = noiseSource(opts.seed ?? 11);
  let p = START_POSE;
  let hint = -1;
  const out: Run = { path: [], offAt: null };
  const bumps = [...(opts.bumps ?? [])];
  const steps = Math.round(opts.seconds / DT);
  for (let k = 0; k <= steps; k++) {
    const t = k * DT;
    if (bumps.length && t >= bumps[0] - 1e-9) {
      bumps.shift();
      p = { ...p, theta: wrapAngle(p.theta + SHOVE) };
    }
    const o = observe(p, hint);
    hint = o.i;
    out.path.push({ ...p, d: o.d, psi: o.psi, t });
    if (Math.abs(o.d) > HALF_WIDTH) {
      out.offAt = t;
      break;
    }
    p = advance(p, policy(o) + noise.normal(opts.wobble));
  }
  return out;
}
