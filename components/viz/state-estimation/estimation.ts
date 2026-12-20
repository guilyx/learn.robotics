/**
 * Shared maths for the state-estimation visuals: Gaussians, simple filters, sensor fusion,
 * a complementary filter and a 1D Kalman filter. Everything is seeded, so the lesson text can
 * quote what the visuals show.
 */
import { noiseSource } from "@/lib/data";

const SQRT_2PI = Math.sqrt(2 * Math.PI);

/** Gaussian probability density at x. */
export const gaussPdf = (x: number, mu: number, sigma: number) =>
  Math.exp(-0.5 * ((x - mu) / sigma) ** 2) / (sigma * SQRT_2PI);

/** Peak height of a Gaussian density. */
export const gaussPeak = (sigma: number) => 1 / (sigma * SQRT_2PI);

/** n standard-normal draws from a fixed seed. */
export function normals(seed: number, n: number) {
  const s = noiseSource(seed);
  return Array.from({ length: n }, () => s.normal(1));
}

/** Mean and (population) standard deviation, like numpy's mean() and std(). */
export function meanStd(xs: ArrayLike<number>, n = xs.length) {
  if (n === 0) return { mean: 0, std: 0 };
  let s = 0;
  for (let i = 0; i < n; i++) s += xs[i];
  const mean = s / n;
  let v = 0;
  for (let i = 0; i < n; i++) v += (xs[i] - mean) ** 2;
  return { mean, std: Math.sqrt(v / n) };
}

export const rms = (a: number[], b: number[], from = 0, to = a.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s / Math.max(1, to - from));
};

/** SVG path of a Gaussian density over [x0, x1], through two scales. */
export function gaussPath(
  mu: number,
  sigma: number,
  sx: (v: number) => number,
  sy: (v: number) => number,
  x0: number,
  x1: number,
  closed = false,
  n = 160,
) {
  const lo = Math.max(x0, mu - 4.5 * sigma);
  const hi = Math.min(x1, mu + 4.5 * sigma);
  if (hi <= lo) return "";
  const pts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const x = lo + ((hi - lo) * i) / n;
    pts.push(`${i ? "L" : "M"}${sx(x).toFixed(1)} ${sy(gaussPdf(x, mu, sigma)).toFixed(1)}`);
  }
  if (closed) pts.push(`L${sx(hi).toFixed(1)} ${sy(0).toFixed(1)} L${sx(lo).toFixed(1)} ${sy(0).toFixed(1)} Z`);
  return pts.join(" ");
}

/* ───────────── Fusion ───────────── */

/**
 * Inverse-variance fusion of two Gaussian estimates. `k` is how far the result moves from the
 * first towards the second (the Kalman gain when the first is a prediction).
 */
export function fuse(m1: number, s1: number, m2: number, s2: number) {
  const v1 = s1 * s1;
  const v2 = s2 * s2;
  const k = v1 / (v1 + v2);
  return { mean: m1 + k * (m2 - m1), sigma: Math.sqrt((v1 * v2) / (v1 + v2)), k };
}

/* ───────────── Lesson 2: smoothing a stream of readings ───────────── */

/** A robot waits in front of a wall, then backs away. Its range sensor reads 10 times a second. */
export const SMOOTH = { dt: 0.1, T: 12, tMove: 4, x0: 1.0, v: 0.3, sigma: 0.1, seed: 21 } as const;

export function smoothScenario() {
  const { dt, T, tMove, x0, v, sigma, seed } = SMOOTH;
  const noise = noiseSource(seed);
  const t: number[] = [];
  const truth: number[] = [];
  const z: number[] = [];
  const n = Math.round(T / dt);
  for (let i = 0; i <= n; i++) {
    const ti = i * dt;
    const x = ti < tMove ? x0 : x0 + v * (ti - tMove);
    t.push(ti);
    truth.push(x);
    z.push(x + noise.normal(sigma));
  }
  return { t, truth, z };
}

/** Average of the last n readings (fewer at the very start). */
export function movingAverage(z: number[], n: number) {
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < z.length; i++) {
    sum += z[i];
    if (i >= n) sum -= z[i - n];
    out.push(sum / Math.min(n, i + 1));
  }
  return out;
}

/** Exponential filter: x̂ ← x̂ + α (z − x̂), starting at the first reading. */
export function expFilter(z: number[], alpha: number) {
  const out: number[] = [];
  let x = z[0];
  for (let i = 0; i < z.length; i++) {
    if (i > 0) x = x + alpha * (z[i] - x);
    out.push(x);
  }
  return out;
}

/**
 * Noise left: RMS error while the robot waits (1.5 s to 4 s, once the filter has a few readings).
 * Lag: how far the estimate trails the robot, on average, over the last 3 s of driving.
 */
export function noiseAndLag(t: number[], truth: number[], est: number[]) {
  let s = 0, n = 0, l = 0, m = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] >= 1.5 - 1e-9 && t[i] < SMOOTH.tMove - 1e-9) {
      s += (est[i] - truth[i]) ** 2;
      n++;
    }
    if (t[i] >= SMOOTH.T - 3 - 1e-9) {
      l += truth[i] - est[i];
      m++;
    }
  }
  return { noise: Math.sqrt(s / n), lag: l / m };
}

/* ───────────── Lesson 3: tilt from a gyro and an accelerometer ───────────── */

const D2R = Math.PI / 180;
export const TILT = { dt: 0.02, T: 10, gyroBias: 1.5, gyroNoise: 0.5, accNoise: 4, seed: 33 } as const;

const smoothstep = (a: number, b: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** True tilt in degrees: lean to 30°, then to −10°, then back upright. */
export function trueTilt(t: number) {
  return 30 * smoothstep(1, 2, t) - 40 * smoothstep(4.5, 5.5, t) + 10 * smoothstep(7.5, 8.5, t);
}

export function tiltScenario() {
  const { dt, T, gyroBias, gyroNoise, accNoise, seed } = TILT;
  const noise = noiseSource(seed);
  const n = Math.round(T / dt);
  const t: number[] = [];
  const truth: number[] = [];
  const gyro: number[] = []; // deg/s, measured over the step that starts here
  const acc: number[] = []; // deg, tilt worked out from gravity
  for (let i = 0; i <= n; i++) {
    const ti = i * dt;
    t.push(ti);
    truth.push(trueTilt(ti));
    gyro.push((trueTilt(ti + dt) - trueTilt(ti)) / dt + gyroBias + noise.normal(gyroNoise));
    acc.push(trueTilt(ti) + noise.normal(accNoise));
  }
  return { t, truth, gyro, acc };
}

/** Integrate the gyro alone, from a known start. */
export function gyroOnly(gyro: number[], dt: number, start: number) {
  const out = [start];
  for (let i = 1; i < gyro.length; i++) out.push(out[i - 1] + gyro[i - 1] * dt);
  return out;
}

/** Complementary filter: θ̂ ← α (θ̂ + ω dt) + (1 − α) θ_acc, from a known start. */
export function complementary(gyro: number[], acc: number[], dt: number, alpha: number, start: number) {
  const out = [start];
  for (let i = 1; i < gyro.length; i++) out.push(alpha * (out[i - 1] + gyro[i - 1] * dt) + (1 - alpha) * acc[i]);
  return out;
}

export const toRad = (d: number) => d * D2R;

/* ───────────── Lesson 4: a 1D Kalman filter over time ───────────── */

/** A robot drives along a corridor: speeds up, cruises, brakes. It knows the speed it commanded. */
export const TRACK = { dt: 0.1, T: 10, slip: 0.02, meas: 0.25, x0: 0, guess: 0.5, guessSigma: 0.5, seed: 47 } as const;

export function commandedSpeed(t: number) {
  return 0.6 * smoothstep(1, 2, t) - 0.6 * smoothstep(7, 8, t);
}

export function trackScenario() {
  const { dt, T, slip, meas, x0, seed } = TRACK;
  const noise = noiseSource(seed);
  const n = Math.round(T / dt);
  const t: number[] = [];
  const truth: number[] = [];
  const u: number[] = []; // commanded move during the step that ends here
  const z: number[] = [];
  let x = x0;
  for (let i = 0; i <= n; i++) {
    const ti = i * dt;
    const move = i === 0 ? 0 : commandedSpeed(ti - dt) * dt;
    if (i > 0) x += move + noise.normal(slip);
    t.push(ti);
    truth.push(x);
    u.push(move);
    z.push(x + noise.normal(meas));
  }
  return { t, truth, u, z };
}

/** 1D Kalman filter: predict with the commanded move, update with each reading. */
export function kalman1d(u: number[], z: number[], qSigma: number, rSigma: number, x0: number, p0Sigma: number) {
  const Q = qSigma * qSigma;
  const R = rSigma * rSigma;
  let x = x0;
  let P = p0Sigma * p0Sigma;
  const mean: number[] = [];
  const sigma: number[] = [];
  const gain: number[] = [];
  for (let i = 0; i < z.length; i++) {
    if (i > 0) {
      x += u[i];
      P += Q;
    }
    const K = P / (P + R);
    x += K * (z[i] - x);
    P = (1 - K) * P;
    mean.push(x);
    sigma.push(Math.sqrt(P));
    gain.push(K);
  }
  return { mean, sigma, gain };
}
