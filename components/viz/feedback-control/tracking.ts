/**
 * Following a planned move with the chapter's cart: PID alone, PID plus feedforward, and a
 * small model predictive controller (MPC) that respects the motor's ±20 N limit.
 *
 * The plan is a smooth "minimum-jerk" move from 0 to 1 m. Every loop k (time t = k * dt) the
 * controller sees the plan at t, decides a command, and the cart takes one step.
 */
import { CART, cartStep } from "./cart";

export type Plan = { t0: number; dur: number; dist: number };

/** Position, speed and acceleration of the plan at time t. */
export function planAt({ t0, dur, dist }: Plan, t: number) {
  const s = Math.min(1, Math.max(0, (t - t0) / dur));
  const moving = t >= t0 && t <= t0 + dur;
  const p = dist * (10 * s ** 3 - 15 * s ** 4 + 6 * s ** 5);
  const v = moving
    ? (dist * (30 * s ** 2 - 60 * s ** 3 + 30 * s ** 4)) / dur
    : 0;
  const a = moving
    ? (dist * (60 * s - 180 * s ** 2 + 120 * s ** 3)) / dur ** 2
    : 0;
  return { p, v, a };
}

export type TrackMode = "pid" | "ff" | "mpc";

export const TRACK_GAINS = { kp: 50, ki: 20, kd: 12, iLimit: 3 };
const MPC = { blocks: 20, blk: 5, rho: 1e-4, sweeps: 60 };

/** Cart position at the end of each block, for a sequence of block commands. */
function predict(x: number, v: number, F: number, U: number[]) {
  const out: number[] = [];
  for (let j = 0; j < U.length; j++) {
    for (let i = 0; i < MPC.blk; i++)
      [x, v, F] = cartStep(x, v, F, U[j], CART.slope);
    out.push(x);
  }
  return out;
}

let cached: { G: number[][]; Hm: number[][] } | null = null;

/** The model is linear, so each block command moves the predicted positions by a fixed pattern. */
function mpcMatrices() {
  if (cached) return cached;
  const n = MPC.blocks;
  const zero = new Array(n).fill(0);
  const base = predict(0, 0, 0, zero);
  const G = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let j = 0; j < n; j++) {
    const U = zero.slice();
    U[j] = 1;
    const y = predict(0, 0, 0, U);
    for (let i = 0; i < n; i++) G[i][j] = y[i] - base[i];
  }
  // Hm = Gᵀ G + rho Dᵀ D, D = first differences of the command
  const Hm = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += G[i][a] * G[i][b];
      let d = 0;
      if (a === b) d = a < n - 1 ? 2 : 1;
      else if (Math.abs(a - b) === 1) d = -1;
      Hm[a][b] = s + MPC.rho * d;
    }
  cached = { G, Hm };
  return cached;
}

export function simulateTracking(mode: TrackMode, plan: Plan, T = 4) {
  const dt = CART.dt;
  const n = Math.round(T / dt);
  const { kp, ki, kd, iLimit } = TRACK_GAINS;
  let x = 0;
  let v = 0;
  let F: number = CART.slope;
  let integral = 0;
  let prevErr: number | null = null;
  let held: number = CART.slope;
  let U = new Array(MPC.blocks).fill(CART.slope);
  const out = {
    t: [] as number[],
    x: [] as number[],
    r: [] as number[],
    u: [] as number[],
    ff: [] as number[],
  };

  for (let k = 0; k < n; k++) {
    const t = k * dt;
    const ref = planAt(plan, t);
    let u: number;
    let ff = 0;
    if (mode === "mpc") {
      if (k % MPC.blk === 0) {
        const { G, Hm } = mpcMatrices();
        const nb = MPC.blocks;
        const free = predict(x, v, F, new Array(nb).fill(0));
        const g = new Array(nb).fill(0);
        for (let j = 0; j < nb; j++) {
          let s = 0;
          for (let i = 0; i < nb; i++)
            s +=
              G[i][j] * (free[i] - planAt(plan, t + (i + 1) * MPC.blk * dt).p);
          g[j] = s;
        }
        g[0] -= MPC.rho * held; // penalise jumping away from the command we're already sending
        U = [...U.slice(1), U[nb - 1]]; // warm start: last plan, shifted by one block
        for (let sweep = 0; sweep < MPC.sweeps; sweep++)
          for (let i = 0; i < nb; i++) {
            let hu = 0;
            for (let j = 0; j < nb; j++) hu += Hm[i][j] * U[j];
            U[i] = Math.max(
              -CART.uMax,
              Math.min(CART.uMax, U[i] - (hu + g[i]) / Hm[i][i]),
            );
          }
        held = U[0];
      }
      u = held;
    } else {
      const e = ref.p - x;
      integral += e * dt;
      const cap = iLimit / ki;
      integral = Math.max(-cap, Math.min(cap, integral));
      const d = prevErr === null ? 0 : (e - prevErr) / dt;
      prevErr = e;
      u = kp * e + ki * integral + kd * d;
      if (mode === "ff") {
        ff = CART.m * ref.a + CART.b * ref.v + CART.slope;
        u += ff;
      }
      u = Math.max(-CART.uMax, Math.min(CART.uMax, u));
    }
    out.t.push(t);
    out.x.push(x);
    out.r.push(ref.p);
    out.u.push(u);
    out.ff.push(ff);
    [x, v, F] = cartStep(x, v, F, u, CART.slope);
  }
  let worst = 0;
  for (let k = 0; k < n; k++)
    worst = Math.max(worst, Math.abs(out.r[k] - out.x[k]));
  const overshoot = Math.max(0, Math.max(...out.x) - plan.dist);
  return { ...out, worst, overshoot };
}
