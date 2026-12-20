/**
 * A small 2D particle filter for the particle-filter lesson. A robot drives a loop round a
 * 10 m × 6 m room and measures its range to three known landmarks. Each particle is a guess of
 * the pose (x, y, θ) with a weight. Pure logic, no drawing, so the lesson's numbers can be checked.
 */
import { noiseSource } from "@/lib/data";
import { wrapAngle, type Pose } from "@/lib/sim";

export const ROOM_W = 10;
export const ROOM_H = 6;
export const LANDMARKS = [
  { x: 1.5, y: 4.9, name: "A" },
  { x: 8.7, y: 5.1, name: "B" },
  { x: 6.4, y: 0.8, name: "C" },
];
/** Real range noise (standard deviation, m). */
export const SIGMA_Z = 0.1;
/** The noise the filter assumes. A bit wider than the real thing, so a few near-misses survive. */
export const SIGMA_FILTER = 0.35;
/** How far round its loop the robot goes per Move (radians of the path parameter). */
const DU = 0.35;

export type Particle = Pose & { w: number };

/** The loop the robot drives: a slightly wobbly ellipse round the middle of the room. */
export function pathAt(u: number): Pose {
  const p = (v: number) => ({ x: 5 + 3.0 * Math.cos(v) + 0.25 * Math.sin(3 * v), y: 3 + 1.7 * Math.sin(v) });
  const a = p(u);
  const b = p(u + 1e-3);
  return { x: a.x, y: a.y, theta: Math.atan2(b.y - a.y, b.x - a.x) };
}

export const inRoom = (p: { x: number; y: number }) => p.x > 0 && p.x < ROOM_W && p.y > 0 && p.y < ROOM_H;

export function ranges(p: { x: number; y: number }) {
  return LANDMARKS.map((l) => Math.hypot(l.x - p.x, l.y - p.y));
}

export function createPF(seed = 5, n = 500, opts: { u0?: number; sigma?: number; motion?: number } = {}) {
  const { u0 = 0.6, sigma = SIGMA_FILTER, motion = 1 } = opts;
  const noise = noiseSource(seed);
  const s = {
    u: u0,
    truth: pathAt(u0),
    particles: [] as Particle[],
    /** The latest range measurement, or null if the robot has moved since. */
    z: null as number[] | null,
    weighed: false,
    resampled: true,
    moves: 0,
    /** Fraction of particles replaced by random guesses at each resample. */
    inject: 0,
  };

  const randomParticle = (count: number): Particle => ({
    x: noise.uniform(0.1, ROOM_W - 0.1),
    y: noise.uniform(0.1, ROOM_H - 0.1),
    theta: noise.uniform(-Math.PI, Math.PI),
    w: 1 / count,
  });

  const scatter = (count = s.particles.length || n) => {
    s.particles = Array.from({ length: count }, () => randomParticle(count));
    s.z = null;
    s.weighed = false;
    s.resampled = true;
  };

  /** Predict: drive the real robot one stretch, then move every particle by the same odometry, plus noise. */
  const move = () => {
    const prev = s.truth;
    s.u += DU;
    s.truth = pathAt(s.u);
    const dx = s.truth.x - prev.x;
    const dy = s.truth.y - prev.y;
    const trans = Math.hypot(dx, dy);
    const rot1 = wrapAngle(Math.atan2(dy, dx) - prev.theta);
    const rot2 = wrapAngle(s.truth.theta - prev.theta - rot1);
    for (const p of s.particles) {
      const r1 = rot1 + noise.normal(motion * (0.1 * Math.abs(rot1) + 0.04 * trans + 0.02));
      const t = trans + noise.normal(motion * (0.1 * trans + 0.02));
      const r2 = rot2 + noise.normal(motion * (0.1 * Math.abs(rot2) + 0.04 * trans + 0.02));
      p.x += t * Math.cos(p.theta + r1);
      p.y += t * Math.sin(p.theta + r1);
      p.theta = wrapAngle(p.theta + r1 + r2);
    }
    s.z = null;
    s.weighed = false;
    s.resampled = false;
    s.moves++;
  };

  /** Measure: the real robot's ranges to the landmarks, with noise. */
  const measure = () => {
    s.z = ranges(s.truth).map((r) => r + noise.normal(SIGMA_Z));
    return s.z;
  };

  /** Weight: how well each guess explains the ranges (a product of Gaussians), normalised. */
  const weigh = () => {
    const z = s.z ?? measure();
    const ps = s.particles;
    const logs = ps.map((p) => {
      if (!inRoom(p)) return -Infinity;
      const d = ranges(p);
      let l = 0;
      for (let j = 0; j < z.length; j++) l -= (z[j] - d[j]) ** 2 / (2 * sigma * sigma);
      return l;
    });
    const max = Math.max(...logs);
    if (!Number.isFinite(max)) {
      scatter();
      return;
    }
    let sum = 0;
    ps.forEach((p, i) => {
      p.w *= Math.exp(logs[i] - max);
      sum += p.w;
    });
    for (const p of ps) p.w /= sum;
    s.weighed = true;
  };

  /** Low-variance resampling: one random offset, N evenly spaced pointers along the cumulative weights. */
  const resample = () => {
    const ps = s.particles;
    const N = ps.length;
    const step = 1 / N;
    const r0 = noise.uniform(0, step);
    const next: Particle[] = [];
    let c = ps[0].w;
    let i = 0;
    const injected = Math.round(N * s.inject);
    for (let m = 0; m < N; m++) {
      const target = r0 + m * step;
      while (target > c && i < N - 1) c += ps[++i].w;
      next.push({ ...ps[i], w: step });
    }
    for (let k = 0; k < injected; k++) next[Math.floor(noise.uniform(0, N))] = randomParticle(N);
    s.particles = next;
    s.resampled = true;
  };

  /** Teleport the real robot half a loop away without telling the filter. */
  const kidnap = () => {
    s.u += Math.PI;
    s.truth = pathAt(s.u);
    s.z = null;
  };

  const estimate = () => {
    let x = 0, y = 0, cs = 0, sn = 0, sw = 0;
    for (const p of s.particles) {
      x += p.w * p.x;
      y += p.w * p.y;
      cs += p.w * Math.cos(p.theta);
      sn += p.w * Math.sin(p.theta);
      sw += p.w;
    }
    x /= sw;
    y /= sw;
    let v = 0;
    for (const p of s.particles) v += (p.w / sw) * ((p.x - x) ** 2 + (p.y - y) ** 2);
    const est: Pose = { x, y, theta: Math.atan2(sn, cs) };
    return { est, spread: Math.sqrt(v), error: Math.hypot(x - s.truth.x, y - s.truth.y) };
  };

  /** Effective number of particles, 1 / Σw² (N when all weights are equal). */
  const effective = () => {
    const sw = s.particles.reduce((a, p) => a + p.w, 0);
    return 1 / s.particles.reduce((a, p) => a + (p.w / sw) ** 2, 0);
  };

  scatter(n);
  return { state: s, scatter, move, measure, weigh, resample, kidnap, estimate, effective };
}

export type PF = ReturnType<typeof createPF>;
