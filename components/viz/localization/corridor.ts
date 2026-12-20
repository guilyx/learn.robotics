/**
 * The 1D corridor used by the belief and Bayes-filter lessons.
 * 20 cells, each 1 m long, with doors in three of them. From the Bayes-filter lesson on, the
 * corridor is a loop: drive off the right end and you come back in on the left.
 * Pure maths, no drawing, so the numbers quoted in the lessons can be checked offline.
 */
import { rng } from "@/lib/data";

export const CELLS = 20;
/** Cells with a door in them (the rest are plain wall). Spaced unevenly so the robot can tell them apart. */
export const DOORS = [3, 6, 13];
/** 1 = door, 0 = wall, for every cell. */
export const WORLD = Array.from({ length: CELLS }, (_, i) => (DOORS.includes(i) ? 1 : 0));

export type Reading = 0 | 1; // 0 = wall, 1 = door

export const uniform = (n = CELLS) => Array.from({ length: n }, () => 1 / n);

export function normalise(b: number[]) {
  const s = b.reduce((a, v) => a + v, 0);
  return s > 0 ? b.map((v) => v / s) : uniform(b.length);
}

/** How likely the reading is in each cell, for a sensor that's right a fraction `pHit` of the time. */
export const likelihood = (reading: Reading, pHit: number, world = WORLD) =>
  world.map((w) => (w === reading ? pHit : 1 - pHit));

/** Measurement update: multiply by the likelihood, then normalise. */
export function sense(b: number[], reading: Reading, pHit: number, world = WORLD) {
  const lik = likelihood(reading, pHit, world);
  return normalise(b.map((p, i) => p * lik[i]));
}

/** Motion noise as a kernel over [one short, exact, one long]. */
export const kernel = (noise: number) => [noise / 2, 1 - noise, noise / 2];

/** Motion update on the loop: shift by `steps` cells and blur with the kernel (a circular convolution). */
export function move(b: number[], steps: number, k: number[]) {
  const n = b.length;
  const half = Math.floor(k.length / 2);
  const out = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < k.length; j++) {
      const to = (((i + steps + j - half) % n) + n) % n;
      out[to] += b[i] * k[j];
    }
  }
  return out;
}

/** Index of the largest value. */
export const argmax = (b: number[]) => b.reduce((best, v, i) => (v > b[best] ? i : best), 0);

/** Probability spread as a Shannon entropy in bits (uniform over 20 cells ≈ 4.32 bits). */
export const entropy = (b: number[]) => -b.reduce((a, p) => (p > 0 ? a + p * Math.log2(p) : a), 0);

/**
 * A seeded robot for the full Bayes-filter demo. The random numbers are drawn once up front, so
 * moving a slider changes the outcome of each draw (thresholds) but never which draw comes next.
 */
export function corridorRun(seed = 18, start = 0) {
  const r = rng(seed);
  const uMove = Array.from({ length: 400 }, () => r());
  const uSense = Array.from({ length: 400 }, () => r());
  return {
    start,
    /** Where the robot really ends up after its k-th move (commanded: +1 cell). */
    actualStep(k: number, noise: number) {
      const u = uMove[k % uMove.length];
      return u < noise / 2 ? 0 : u < noise ? 2 : 1;
    },
    /** What the sensor reports on its k-th reading, from the true cell. */
    reading(k: number, cell: number, pHit: number): Reading {
      const truth = WORLD[((cell % CELLS) + CELLS) % CELLS] as Reading;
      return uSense[k % uSense.length] < pHit ? truth : ((1 - truth) as Reading);
    },
  };
}
