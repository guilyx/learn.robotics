/**
 * Monte Carlo localization for the landing-page robot. Pure logic, no drawing, so it can be
 * tuned and tested offline (scripts/check-hero.ts) and rendered by HeroRobot.
 */
import { noiseSource } from "@/lib/data";
import { castRay, rectSegments, inRect, wrapAngle, type Pose, type Rect, type Segment } from "@/lib/sim";

export const W = 10; // room is W × W metres
export const N = 900; // particles
export const BEAMS_SHOWN = 36;
export const BEAMS_USED = 16;
export const MAX_RANGE = 15;
export const ROBOT_R = 0.24;
const UPDATE_EVERY = 0.35; // s between measurement updates
const SIGMA_LOST = 0.9; // laser noise the filter assumes while it's lost (wide = cautious)
const SIGMA_FOUND = 0.3; // … and once it's sure
const OUTLIER = 3; // cap on any single beam's penalty, so one odd reading can't kill a good guess

export const OBSTACLES: Rect[] = [
  // Deliberately lopsided: a symmetric room has two equally good answers.
  { x0: 4.0, y0: 4.55, x1: 5.5, y1: 5.65 }, // pillar
  { x0: 0, y0: 0, x1: 1.5, y1: 1.2 }, // shelf
  { x0: 5.6, y0: 9.35, x1: 9.0, y1: 10 }, // bench along the top wall
  { x0: 9.25, y0: 3.0, x1: 10, y1: 4.4 }, // stub on the right wall
  { x0: 0.7, y0: 7.9, x1: 1.8, y1: 8.9 }, // table
  { x0: 6.5, y0: 0, x1: 7.1, y1: 1.0 }, // stub on the bottom wall
];
const ROOM: Rect = { x0: 0, y0: 0, x1: W, y1: W };
export const SEGMENTS: Segment[] = [...rectSegments(ROOM), ...OBSTACLES.flatMap(rectSegments)];

export const free = (x: number, y: number) =>
  x > 0.15 && x < W - 0.15 && y > 0.15 && y < W - 0.15 && !OBSTACLES.some((o) => inRect({ x, y }, o, 0.12));

/** The loop the robot drives: a wobbly circle around the pillar. */
export function pathAt(u: number): Pose {
  const r = (v: number) => 3.1 + 0.45 * Math.sin(3 * v + 0.6);
  const p = (v: number) => ({ x: 5 + r(v) * Math.cos(v), y: 5 + r(v) * Math.sin(v) });
  const a = p(u);
  const b = p(u + 1e-3);
  return { x: a.x, y: a.y, theta: Math.atan2(b.y - a.y, b.x - a.x) };
}

export type Particle = Pose & { w: number };
export type Beam = { a: number; r: number };

export function createMCL(seed = 11) {
  const noise = noiseSource(seed);
  const s = {
    u: 0.4,
    truth: pathAt(0.4),
    particles: [] as Particle[],
    est: { x: 5, y: 5, theta: 0 } as Pose,
    spread: 99,
    found: false,
    sinceFound: 0,
    sinceUpdate: 0,
    misfits: 0,
    scan: [] as Beam[],
  };

  const randomFree = (): Particle => {
    let x = 0, y = 0;
    do {
      x = noise.uniform(0, W);
      y = noise.uniform(0, W);
    } while (!free(x, y));
    return { x, y, theta: noise.uniform(-Math.PI, Math.PI), w: 1 / N };
  };

  const scatter = () => {
    s.particles = Array.from({ length: N }, randomFree);
    s.found = false;
    s.sinceFound = 0;
    s.spread = 99;
  };

  const sense = (p: Pose, beams: number, noisy: boolean): Beam[] => {
    const out: Beam[] = [];
    for (let k = 0; k < beams; k++) {
      const a = (k / beams) * Math.PI * 2;
      let r = castRay(p, p.theta + a, SEGMENTS, MAX_RANGE);
      if (noisy && r < MAX_RANGE) r = Math.max(0.05, r + noise.normal(0.03));
      out.push({ a, r });
    }
    return out;
  };

  const estimate = () => {
    let x = 0, y = 0, cs = 0, sn = 0;
    for (const p of s.particles) {
      x += p.w * p.x;
      y += p.w * p.y;
      cs += p.w * Math.cos(p.theta);
      sn += p.w * Math.sin(p.theta);
    }
    let v = 0;
    for (const p of s.particles) v += p.w * ((p.x - x) ** 2 + (p.y - y) ** 2);
    s.est = { x, y, theta: Math.atan2(sn, cs) };
    s.spread = Math.sqrt(v);
  };

  const resample = () => {
    const ps = s.particles;
    const next: Particle[] = [];
    const step = 1 / N;
    const r0 = noise.uniform(0, step);
    let c = ps[0].w;
    let i = 0;
    const inject = s.found ? 0 : Math.round(N * 0.03);
    for (let m = 0; m < N; m++) {
      const target = r0 + m * step;
      while (target > c && i < ps.length - 1) c += ps[++i].w;
      if (m < inject) {
        next.push(randomFree());
        continue;
      }
      const p = ps[i];
      next.push({
        x: p.x + noise.normal(0.025),
        y: p.y + noise.normal(0.025),
        theta: wrapAngle(p.theta + noise.normal(0.015)),
        w: step,
      });
    }
    s.particles = next;
  };

  const measurementUpdate = () => {
    const z = sense(s.truth, BEAMS_USED, true);
    // Anneal: assume noisy sensors while the guesses are spread out, trust them more as they agree.
    const sigma = Math.max(SIGMA_FOUND, Math.min(SIGMA_LOST, s.spread * 0.6));
    const ps = s.particles;
    const logs = new Float64Array(ps.length);
    let maxLog = -Infinity;
    let best = 0;
    // While lost, soften every update (tempering) so the cloud can't commit after one glance.
    const beta = s.spread > 1 ? 0.35 : 1;
    ps.forEach((p, i) => {
      if (!free(p.x, p.y)) {
        logs[i] = -Infinity;
        return;
      }
      let l = 0;
      for (const { a, r } of z) {
        const rh = castRay(p, p.theta + a, SEGMENTS, MAX_RANGE);
        l -= Math.min(OUTLIER, ((r - rh) ** 2) / (2 * sigma * sigma));
      }
      logs[i] = beta * l;
      if (logs[i] > maxLog) {
        maxLog = logs[i];
        best = i;
      }
    });
    let sum = 0;
    ps.forEach((p, i) => {
      p.w *= Number.isFinite(logs[i]) ? Math.exp(logs[i] - maxLog) : 0;
      sum += p.w;
    });
    if (!(sum > 0)) return scatter();
    let sq = 0;
    for (const p of ps) {
      p.w /= sum;
      sq += p.w * p.w;
    }
    estimate();
    if (1 / sq < N * 0.5) resample();
    // If even the best guess explains the laser badly, the cloud has settled somewhere wrong.
    // Spread two thirds of the guesses out again (the idea behind "augmented" MCL).
    const bp = ps[best];
    let misfit = 0;
    for (const { a, r } of z) {
      const rh = castRay(bp, bp.theta + a, SEGMENTS, MAX_RANGE);
      misfit += Math.min(OUTLIER, ((r - rh) ** 2) / (2 * SIGMA_FOUND * SIGMA_FOUND));
    }
    const fitsWell = misfit / BEAMS_USED <= 0.35;
    // "Found" means the guesses agree *and* the best one explains what the laser sees.
    s.found = s.spread < 0.35 && fitsWell;
    s.misfits = s.spread < 1 && !fitsWell ? s.misfits + 1 : 0;
    if (s.misfits >= 3) {
      s.misfits = 0;
      for (let k = 0; k < (2 * N) / 3; k++) s.particles[Math.floor(noise.uniform(0, N))] = randomFree();
      for (const p of s.particles) p.w = 1 / N;
      estimate();
      s.found = false;
      s.sinceFound = 0;
    }
  };

  const advance = (dt: number) => {
    const prev = s.truth;
    s.u += 0.27 * dt;
    s.truth = pathAt(s.u);
    // Odometry: the motion in the robot's own frame, as wheel encoders would report it.
    const dx = s.truth.x - prev.x;
    const dy = s.truth.y - prev.y;
    const trans = Math.hypot(dx, dy);
    const rot1 = wrapAngle(Math.atan2(dy, dx) - prev.theta);
    const rot2 = wrapAngle(s.truth.theta - prev.theta - rot1);
    for (const p of s.particles) {
      const r1 = rot1 + noise.normal(0.05 * Math.abs(rot1) + 0.02 * trans + 0.001);
      const t = trans + noise.normal(0.06 * trans + 0.001);
      const r2 = rot2 + noise.normal(0.05 * Math.abs(rot2) + 0.02 * trans + 0.001);
      p.x += t * Math.cos(p.theta + r1);
      p.y += t * Math.sin(p.theta + r1);
      p.theta = wrapAngle(p.theta + r1 + r2);
    }
    s.sinceUpdate += dt;
    if (s.sinceUpdate >= UPDATE_EVERY) {
      s.sinceUpdate = 0;
      measurementUpdate();
    }
    estimate();
    if (s.found) s.sinceFound += dt;
    if (s.sinceFound > 14) scatter();
    s.scan = sense(s.truth, BEAMS_SHOWN, true);
  };

  scatter();
  return { state: s, advance, scatter, error: () => Math.hypot(s.est.x - s.truth.x, s.est.y - s.truth.y) };
}
