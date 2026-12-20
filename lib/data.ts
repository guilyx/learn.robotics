/**
 * Deterministic randomness for visuals. Same seed → same noise for everyone,
 * so lesson text can refer to "the reading that jumps at t = 3 s" and be right.
 */

/** mulberry32: tiny, fast, seeded PRNG in [0, 1). */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal via Box–Muller. */
export function gaussian(rand: () => number) {
  let u = 0;
  while (u === 0) u = rand();
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** A seeded noise source: `noise.normal(sigma)` and `noise.uniform(lo, hi)`. */
export function noiseSource(seed = 1) {
  const r = rng(seed);
  return {
    rand: r,
    normal: (sigma = 1, mean = 0) => mean + sigma * gaussian(r),
    uniform: (lo = 0, hi = 1) => lo + (hi - lo) * r(),
  };
}
