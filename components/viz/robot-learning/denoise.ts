/**
 * The averaging trap, and how a diffusion policy avoids it. Ten demonstrations drive down a
 * corridor past a box: five go round it on the left, five on the right. A path is the robot's
 * sideways offset y at evenly spaced points along the corridor.
 *
 * Averaging the demos gives a path straight through the box. A diffusion policy instead starts
 * from a random path and removes noise step by step. Here the "trained network" is replaced by
 * the exact best denoiser for these ten demos: a weighted average of the demos, weighted by how
 * close each one is to the current noisy path. With lots of noise the weights are almost equal
 * (so it heads for the average); as the noise shrinks, the nearest demos win and the path
 * commits to one side.
 */

import { noiseSource } from "@/lib/data";

export const LENGTH = 6; // m
export const NPTS = 25; // points along the path, including both ends (pinned at y = 0)
export const XS = Array.from({ length: NPTS }, (_, j) => (j / (NPTS - 1)) * LENGTH);
export const BOX = { x0: 2.4, x1: 3.6, y0: -0.45, y1: 0.45 };
export const ROBOT_R = 0.15;

const bump = (x: number) => Math.pow(Math.sin((Math.PI * x) / LENGTH), 2);

export const DEMOS: number[][] = (() => {
  const n = noiseSource(5);
  const out: number[][] = [];
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const h = n.uniform(0.85, 1.2);
    const skew = n.uniform(-0.12, 0.12);
    out.push(XS.map((x) => side * h * bump(x) * (1 + skew * Math.sin((2 * Math.PI * x) / LENGTH))));
  }
  return out;
})();

export const AVERAGE = XS.map((_, j) => DEMOS.reduce((s, d) => s + d[j], 0) / DEMOS.length);

/** Noise levels, from very noisy to almost clean. */
export const SIGMAS = Array.from({ length: 31 }, (_, k) => 2.0 * Math.pow(0.005 / 2.0, k / 30));

/** The ideal denoiser for the ten demos at noise level sigma. */
export function denoise(y: number[], sigma: number) {
  const logw = DEMOS.map((d) => -d.reduce((s, v, j) => s + (v - y[j]) ** 2, 0) / (2 * sigma * sigma));
  const m = Math.max(...logw);
  const w = logw.map((l) => Math.exp(l - m));
  const z = w.reduce((a, b) => a + b, 0);
  return XS.map((_, j) => DEMOS.reduce((s, d, i) => s + (w[i] / z) * d[j], 0));
}

/** Every intermediate path of one sampling run, from pure noise to a clean path. */
export function sample(seed: number) {
  const n = noiseSource(seed);
  let y = XS.map((_, j) => (j === 0 || j === NPTS - 1 ? 0 : n.normal(SIGMAS[0])));
  const steps: number[][] = [y];
  for (let k = 0; k < SIGMAS.length; k++) {
    const D = denoise(y, SIGMAS[k]);
    const ratio = k + 1 < SIGMAS.length ? SIGMAS[k + 1] / SIGMAS[k] : 0;
    y = D.map((d, j) => (j === 0 || j === NPTS - 1 ? 0 : d + ratio * (y[j] - d)));
    steps.push(y);
  }
  return steps;
}

/** Does a path (as offsets at XS) pass through the box, allowing for the robot's radius? */
export function hitsBox(y: number[]) {
  for (let j = 0; j < NPTS - 1; j++)
    for (let s = 0; s <= 10; s++) {
      const x = XS[j] + ((XS[j + 1] - XS[j]) * s) / 10;
      const yy = y[j] + ((y[j + 1] - y[j]) * s) / 10;
      if (x > BOX.x0 - ROBOT_R && x < BOX.x1 + ROBOT_R && yy > BOX.y0 - ROBOT_R && yy < BOX.y1 + ROBOT_R) return true;
    }
  return false;
}

export const side = (y: number[]) => (hitsBox(y) ? "box" : y[Math.floor(NPTS / 2)] > 0 ? "left" : "right");
