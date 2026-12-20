/**
 * A toy for domain randomisation. A delivery robot drives at 2 m/s towards a dock and must stop on
 * the mark, with a shelf 12 cm beyond it. Its policy is one number, learned in simulation: brake
 * when the range sensor says the dock is closer than b metres. How hard it can brake depends on the
 * floor's grip (friction coefficient μ): at most μ·g, and never more than the motors' 6 m/s².
 *
 * "Training" tries every b from 0.10 to 1.20 m on the simulated floors and keeps the one with the
 * shortest average time to dock, counting any crash as infinitely bad. The same maths runs in the
 * lesson's Python cell.
 */

export const DOCK = 2.5; // m from the start to the mark
export const V0 = 2.0; // m/s cruising speed
export const A_MOTOR = 6.0; // m/s², hardest the motors can brake
export const G = 9.81;
export const SHELF = 0.12; // m past the mark: hit the shelf
export const CREEP = 0.25; // m/s, the slow shuffle onto the mark after stopping
export const TOL = 0.02; // m: this close counts as on the mark

/** Ten simulated floors with grip drawn at random between 0.3 and 0.9 (numpy seed 1, rounded). */
export const RANDOM_FLOORS = [0.61, 0.87, 0.39, 0.87, 0.49, 0.55, 0.8, 0.55, 0.63, 0.32];
export const SIM_FLOOR = 0.8;
export const REAL_FLOOR = 0.4;

export const decel = (grip: number) => Math.min(A_MOTOR, grip * G);
export const stopDistance = (grip: number) => (V0 * V0) / (2 * decel(grip));

/** Time to dock (s), or Infinity if the robot hits the shelf. */
export function dockTime(b: number, grip: number) {
  const a = decel(grip);
  const err = DOCK - b + (V0 * V0) / (2 * a) - DOCK; // where it stops, relative to the mark
  if (err > SHELF) return Infinity;
  let t = (DOCK - b) / V0 + V0 / a;
  if (Math.abs(err) > TOL) t += Math.abs(err) / CREEP;
  return t;
}

export const CANDIDATES = Array.from({ length: 111 }, (_, i) => Math.round((0.1 + i * 0.01) * 100) / 100);

export function train(floors: number[]) {
  let best = CANDIDATES[0];
  let bestT = Infinity;
  for (const b of CANDIDATES) {
    const m = floors.reduce((s, g) => s + dockTime(b, g), 0) / floors.length;
    if (m < bestT) {
      bestT = m;
      best = b;
    }
  }
  return best;
}

/** Position (m from the start) and phase at time t, for brake distance b on a floor. */
export function motion(b: number, grip: number, t: number) {
  const a = decel(grip);
  const t1 = (DOCK - b) / V0;
  const stop = DOCK - b + (V0 * V0) / (2 * a);
  const err = stop - DOCK;
  if (t <= t1) return { x: V0 * t, v: V0, phase: "cruise" as const, done: false, crashed: false };
  const tb = Math.min(t - t1, V0 / a);
  const x = DOCK - b + V0 * tb - 0.5 * a * tb * tb;
  if (err > SHELF && x >= DOCK + SHELF) return { x: DOCK + SHELF, v: 0, phase: "crash" as const, done: true, crashed: true };
  if (t - t1 < V0 / a) return { x, v: V0 - a * tb, phase: "brake" as const, done: false, crashed: false };
  if (Math.abs(err) <= TOL) return { x: stop, v: 0, phase: "docked" as const, done: true, crashed: false };
  const tc = t - t1 - V0 / a;
  const left = Math.abs(err) - CREEP * tc;
  if (left <= 0) return { x: DOCK, v: 0, phase: "docked" as const, done: true, crashed: false };
  return { x: DOCK + Math.sign(err) * left, v: -Math.sign(err) * CREEP, phase: "creep" as const, done: false, crashed: false };
}
