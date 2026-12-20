/**
 * The chapter's plant: a small robot cart on a ramp, holding a position along it.
 *
 *   motor:  F += (u - F) * dt / tau          (the motor takes a moment to build up force)
 *   cart:   a = (F - slope - b * v) / m      (the ramp pulls it back, friction slows it)
 *           v += a * dt;  x += v * dt        (semi-implicit Euler, chapter 1)
 *
 * x is the distance along the ramp in metres (uphill is +). The controller runs every dt.
 * The Python cells in the lessons use exactly these numbers and this update order, so the
 * visuals and the code agree.
 */
import { noiseSource } from "@/lib/data";

export const CART = {
  /** kg */
  m: 2,
  /** N per m/s of rolling friction */
  b: 6,
  /** s, motor lag */
  tau: 0.1,
  /** N, how hard the ramp pulls the cart back down (2 kg on a ~6° ramp) */
  slope: 2,
  /** N, the most the motor can push either way */
  uMax: 20,
  /** s, the loop runs 100 times a second */
  dt: 0.01,
  /** degrees, the ramp angle that gives m g sin(angle) = 2 N */
  rampDeg: (Math.asin(2 / (2 * 9.81)) * 180) / Math.PI,
} as const;

/** One step of the cart. Returns the new [x, v, F]. */
export function cartStep(
  x: number,
  v: number,
  F: number,
  u: number,
  slope: number,
  tau: number = CART.tau,
) {
  const dt = CART.dt;
  F = tau > 0 ? F + ((u - F) * dt) / tau : u;
  const a = (F - slope - CART.b * v) / CART.m;
  v = v + a * dt;
  x = x + v * dt;
  return [x, v, F] as const;
}

/* ───────────── On-off control ───────────── */

export type OnOffConfig = {
  /** motor lag in seconds (0 = instant) */
  lag: number;
  /** sensor noise, standard deviation in metres */
  noise: number;
  /** half-width of the dead band in metres (0 = no hysteresis) */
  band: number;
  /** force when on, N */
  uOn?: number;
  target?: number;
  x0?: number;
  T?: number;
  seed?: number;
};

export function simulateOnOff({
  lag,
  noise,
  band,
  uOn = 4,
  target = 1,
  x0 = 0.8,
  T = 10,
  seed = 5,
}: OnOffConfig) {
  const n = Math.round(T / CART.dt);
  const rand = noiseSource(seed);
  let x = x0;
  let v = 0;
  let F: number = CART.slope; // held still at the start: the motor is already pushing 2 N
  let on: boolean = false;
  const t: number[] = [];
  const xs: number[] = [];
  const meas: number[] = [];
  const ons: boolean[] = [];
  const switchTimes: number[] = [];
  for (let k = 0; k < n; k++) {
    const m = x + (noise > 0 ? rand.normal(noise) : 0);
    const e = target - m;
    let next: boolean = on;
    if (e > band) next = true;
    else if (e < -band) next = false;
    if (next !== on && k > 0) switchTimes.push(k * CART.dt);
    on = next;
    [x, v, F] = cartStep(x, v, F, on ? uOn : 0, CART.slope, lag);
    t.push((k + 1) * CART.dt);
    xs.push(x);
    meas.push(m);
    ons.push(on);
  }
  return { t, x: xs, meas, on: ons, switchTimes };
}

/* ───────────── PID ───────────── */

export type PidConfig = {
  kp: number;
  ki?: number;
  kd?: number;
  target?: number;
  x0?: number;
  /** seconds to simulate */
  T?: number;
  /** N the ramp pulls back with (0 = flat ground) */
  slope?: number;
  /** sensor noise, standard deviation in metres */
  noise?: number;
  seed?: number;
  /** anti-windup: the most the I term may push, in N (undefined = no limit) */
  iLimit?: number;
  /** low-pass filter on the D term, time constant in seconds (0 = none) */
  dFilter?: number;
  /** the wheel is jammed (cart can't move) until this time, s */
  stuckUntil?: number;
};

export type PidTrace = {
  t: number[];
  x: number[];
  meas: number[];
  /** the command actually sent (after the motor limit) */
  u: number[];
  p: number[];
  i: number[];
  d: number[];
  /** force the motor is producing */
  F: number[];
};

export function simulatePid({
  kp,
  ki = 0,
  kd = 0,
  target = 1,
  x0 = 0,
  T = 6,
  slope = CART.slope,
  noise = 0,
  seed = 11,
  iLimit,
  dFilter = 0,
  stuckUntil = 0,
}: PidConfig): PidTrace {
  const dt = CART.dt;
  const n = Math.round(T / dt);
  const rand = noiseSource(seed);
  let x = x0;
  let v = 0;
  let F = slope; // at rest at the start, the motor already holding it against the ramp
  let integral = 0;
  let prevErr: number | null = null;
  let dState = 0;
  const out: PidTrace = {
    t: [],
    x: [],
    meas: [],
    u: [],
    p: [],
    i: [],
    d: [],
    F: [],
  };
  for (let k = 0; k < n; k++) {
    const m = x + (noise > 0 ? rand.normal(noise) : 0);
    const e = target - m;
    integral += e * dt;
    if (iLimit !== undefined && ki > 0) {
      const lim = iLimit / ki;
      integral = Math.max(-lim, Math.min(lim, integral));
    }
    const dRaw = prevErr === null ? 0 : (e - prevErr) / dt;
    prevErr = e;
    dState =
      dFilter > 0 ? dState + ((dRaw - dState) * dt) / (dFilter + dt) : dRaw;
    const p = kp * e;
    const i = ki * integral;
    const d = kd * dState;
    const u = Math.max(-CART.uMax, Math.min(CART.uMax, p + i + d));
    const stuck = k * dt < stuckUntil;
    if (stuck) {
      F = F + ((u - F) * dt) / CART.tau;
      v = 0;
    } else {
      [x, v, F] = cartStep(x, v, F, u, slope);
    }
    out.t.push((k + 1) * dt);
    out.x.push(x);
    out.meas.push(m);
    out.u.push(u);
    out.p.push(p);
    out.i.push(i);
    out.d.push(d);
    out.F.push(F);
  }
  return out;
}

/* ───────────── Reading a step response ───────────── */

export type StepMetrics = {
  /** the value it settles to (mean of the last 0.5 s) */
  final: number;
  /** 10% → 90% of the way to the final value, s (null if it never gets there) */
  rise: number | null;
  t10: number | null;
  t90: number | null;
  /** how far past the final value it peaks, as a fraction of the step */
  overshoot: number;
  peakT: number;
  peak: number;
  /** when it last enters the ±band around the final value, s (null = still outside at the end) */
  settling: number | null;
  /** target − final, m */
  sse: number;
};

export function stepMetrics(
  t: number[],
  x: number[],
  target: number,
  x0 = 0,
  band = 0.02,
): StepMetrics {
  const n = x.length;
  const tail = Math.max(1, Math.round(0.5 / CART.dt));
  let final = 0;
  for (let k = n - tail; k < n; k++) final += x[k];
  final /= tail;
  const step = final - x0;
  const dir = step >= 0 ? 1 : -1;
  const frac = (y: number) => (Math.abs(step) < 1e-9 ? 0 : (y - x0) / step);
  let t10: number | null = null;
  let t90: number | null = null;
  let peak = x[0];
  let peakT = t[0];
  for (let k = 0; k < n; k++) {
    const f = frac(x[k]);
    if (t10 === null && f >= 0.1) t10 = t[k];
    if (t90 === null && f >= 0.9) t90 = t[k];
    if (dir * (x[k] - peak) > 0) {
      peak = x[k];
      peakT = t[k];
    }
  }
  const overshoot =
    Math.abs(step) < 1e-9
      ? 0
      : Math.max(0, (dir * (peak - final)) / Math.abs(step));
  const tol = band * Math.abs(step);
  let settling: number | null = 0;
  // tail wobble bigger than the band: it never settles
  let tailOut = false;
  for (let k = n - tail; k < n; k++)
    if (Math.abs(x[k] - final) > tol) tailOut = true;
  if (tailOut) settling = null;
  else
    for (let k = n - 1; k >= 0; k--)
      if (Math.abs(x[k] - final) > tol) {
        settling = t[k];
        break;
      }
  return {
    final,
    rise: t10 !== null && t90 !== null ? t90 - t10 : null,
    t10,
    t90,
    overshoot,
    peak,
    peakT,
    settling,
    sse: target - final,
  };
}

/** SVG path through (t, y) samples, skipping points so long traces stay light. */
export function tracePath(
  t: number[],
  y: number[],
  sx: (v: number) => number,
  sy: (v: number) => number,
  every = 1,
  upTo = t.length,
) {
  const parts: string[] = [];
  const last = Math.min(upTo, t.length) - 1;
  for (let k = 0; k <= last; k += every)
    parts.push(
      `${parts.length ? "L" : "M"}${sx(t[k]).toFixed(1)} ${sy(y[k]).toFixed(1)}`,
    );
  if (last >= 0 && last % every !== 0)
    parts.push(`L${sx(t[last]).toFixed(1)} ${sy(y[last]).toFixed(1)}`);
  return parts.join(" ");
}
