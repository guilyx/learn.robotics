/**
 * Side-view simulations for "Why legs?": a two-axle wheeled robot and a walking robot crossing
 * the same terrain. Both are computed up front into frames, then played back.
 */

import { legIK, type Terrain, type XY } from "./legged";

export const WHEEL_R = 0.1; // m
export const WHEELBASE = 0.44; // m
export const LEG = { l1: 0.22, l2: 0.22, hipGap: 0.44, stand: 0.32 };
export const START_X = 0.45; // body centre at the start
export const END_X = 3.35;
export const SIM_DT = 1 / 60;

export type Outcome = { ok: boolean; message: string; at: number };

/* ───────────── Wheels ───────────── */

export type WheelFrame = { front: XY; rear: XY };

/**
 * Height of a wheel centre above x as it rolls over the terrain: the highest point of the ground
 * within one radius, lifted by the circle. Also returns where it touches, to tell whether the
 * contact is below the axle (the wheel can roll up) or level with it (it's pushing into a wall).
 */
function wheelCentre(t: Terrain, x: number, r: number, edges: number[]) {
  let best = -Infinity;
  let at = x;
  const consider = (u: number) => {
    const h = t.height(u);
    if (h === null) return;
    const dx = u - x;
    if (Math.abs(dx) > r) return;
    const y = h + Math.sqrt(Math.max(0, r * r - dx * dx));
    if (y > best + 1e-12) {
      best = y;
      at = u;
    }
  };
  const n = 80;
  for (let i = 0; i <= n; i++) consider(x - r + (2 * r * i) / n);
  for (const e of edges) {
    consider(e);
    consider(e - 1e-9);
    consider(e + 1e-9);
  }
  if (best === -Infinity) return null;
  return { y: best, contact: { x: at, y: t.height(at) ?? 0 } };
}

export function simWheels(t: Terrain) {
  const frames: WheelFrame[] = [];
  const speed = 0.4; // m/s
  let xf = START_X + WHEELBASE / 2;
  let outcome: Outcome = { ok: true, message: "made it across", at: 0 };
  const edges = [...t.edges, ...(t.gap ? [t.gap.x0, t.gap.x1] : [])];
  for (let k = 0; k < 4000; k++) {
    const xr = xf - WHEELBASE;
    const f = wheelCentre(t, xf, WHEEL_R, edges);
    const r = wheelCentre(t, xr, WHEEL_R, edges);
    if (!f) {
      // the front wheel has nothing under it: it drops into the gap
      const last = frames[frames.length - 1];
      for (let i = 1; i <= 24; i++) {
        const drop = 0.22 * (1 - Math.pow(1 - i / 24, 2));
        frames.push({ front: { x: last.front.x + 0.004 * i, y: last.front.y - drop }, rear: last.rear });
      }
      outcome = { ok: false, message: "the front wheel drops into the gap", at: frames.length - 1 };
      break;
    }
    // Rolling forward, the wheel meets ground ahead of it. If that ground is level with the axle
    // or higher, the push is straight into a wall: no amount of torque lifts the wheel.
    const prev = frames[frames.length - 1];
    const axle = prev ? prev.front.y : f.y;
    let pushingWall = false;
    for (let i = 0; i <= 40 && prev; i++) {
      const u = prev.front.x + ((xf + WHEEL_R - prev.front.x) * i) / 40;
      const h = t.height(u);
      if (u > prev.front.x + 1e-9 && h !== null && h >= axle - 1e-9) pushingWall = true;
    }
    for (const e of edges) {
      const h = t.height(e + 1e-9);
      if (prev && e > prev.front.x && e <= xf + WHEEL_R && h !== null && h >= axle - 1e-9) pushingWall = true;
    }
    if (pushingWall) {
      xf = prev.front.x;
      frames.push({ front: prev.front, rear: prev.rear });
      outcome = { ok: false, message: t.gap ? "stuck: wedged in the gap" : "stuck: the step reaches the axle", at: frames.length - 1 };
      break;
    }
    frames.push({ front: { x: xf, y: f.y }, rear: { x: xr, y: r ? r.y : WHEEL_R } });
    if (xf - WHEELBASE / 2 >= END_X) {
      outcome = { ok: true, message: "made it across", at: frames.length - 1 };
      break;
    }
    xf += speed * SIM_DT;
  }
  return { frames, outcome };
}

/* ───────────── Legs ───────────── */

export type LegFrame = {
  body: number; // body centre x
  hips: [XY, XY]; // hind, front
  feet: [XY, XY];
  knees: [XY, XY];
  swinging: [boolean, boolean];
  /** Where each swinging foot is headed (the robot's plan), else null. */
  targets: [XY | null, XY | null];
  /** How many footholds have been stepped on so far. */
  placed: number;
};

const EDGE_CLEAR = 0.05;
const AHEAD = 0.14; // aim this far ahead of the hip
const REACH_FWD = 0.28; // furthest ahead of the hip a foot can land
const TRIGGER = 0.06; // step once the hip is this far past the foot
const MAX_LAG = 0.18; // the hip can't get further than this past its foot
export const MAX_RISE = 0.25; // tallest step up a leg can make
const SWING_T = 0.35; // s

function validFoothold(t: Terrain, x: number) {
  const h = t.height(x);
  if (h === null) return false;
  if (t.gap && x > t.gap.x0 - EDGE_CLEAR && x < t.gap.x1 + EDGE_CLEAR) return false;
  for (const e of t.edges) if (Math.abs(x - e) < EDGE_CLEAR) return false;
  return true;
}

function pickFoothold(t: Terrain, hipX: number, from: XY) {
  const want = hipX + AHEAD;
  let best: number | null = null;
  for (let i = 0; i <= 120; i++) {
    const x = hipX - 0.02 + ((REACH_FWD + 0.02) * i) / 120;
    if (x < from.x + 0.03) continue;
    if (!validFoothold(t, x)) continue;
    const h = t.height(x)!;
    if (h - from.y > MAX_RISE + 1e-9) continue;
    if (best === null || Math.abs(x - want) < Math.abs(best - want)) best = x;
  }
  return best === null ? null : { x: best, y: t.height(best)! };
}

/** Highest ground between two x positions (for swing clearance). */
function maxGround(t: Terrain, a: number, b: number) {
  let m = -Infinity;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  for (let i = 0; i <= 40; i++) {
    const h = t.height(lo + ((hi - lo) * i) / 40);
    if (h !== null) m = Math.max(m, h);
  }
  return m;
}

const ease = (k: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, k)));

export function simLegs(t: Terrain) {
  const speed = 0.3; // m/s
  let body = START_X;
  type LegState = { foot: XY; swing: null | { from: XY; to: XY; top: number; k: number } };
  const legs: LegState[] = [
    { foot: { x: body - LEG.hipGap / 2 - 0.03, y: 0 }, swing: null },
    { foot: { x: body + LEG.hipGap / 2 + 0.03, y: 0 }, swing: null },
  ];
  const frames: LegFrame[] = [];
  const footholds: XY[] = [];
  let outcome: Outcome = { ok: true, message: "made it across", at: 0 };
  // support height under each hip: where its foot stands (blended through a swing)
  const support = (l: LegState) => (l.swing ? l.swing.from.y + (l.swing.to.y - l.swing.from.y) * ease(l.swing.k) : l.foot.y);

  for (let k = 0; k < 4000; k++) {
    const hipX = [body - LEG.hipGap / 2, body + LEG.hipGap / 2];
    // start a step? (one leg at a time, so the robot always has a foot down)
    const order = hipX[1] - legs[1].foot.x >= hipX[0] - legs[0].foot.x ? [1, 0] : [0, 1];
    for (const i of order) {
      const l = legs[i];
      const other = legs[1 - i];
      if (l.swing || other.swing) continue;
      if (hipX[i] - l.foot.x < TRIGGER) continue;
      const to = pickFoothold(t, hipX[i], l.foot);
      if (!to) continue;
      const top = Math.max(l.foot.y, to.y, maxGround(t, l.foot.x, to.x)) + 0.07;
      l.swing = { from: l.foot, to, top, k: 0 };
      break;
    }
    // a planted foot left too far behind holds the body back: it waits for the other leg to land,
    // and if that leg is down and there's still nowhere to step, the robot is stuck
    const held = legs.some((l, i) => !l.swing && hipX[i] - l.foot.x >= MAX_LAG);
    const stuck = held && !legs[0].swing && !legs[1].swing;
    const hips = hipX.map((x, i) => ({ x, y: support(legs[i]) + LEG.stand })) as [XY, XY];
    const feet = legs.map((l) => {
      if (!l.swing) return l.foot;
      const s = l.swing;
      const x = s.from.x + (s.to.x - s.from.x) * ease((s.k - 0.2) / 0.6);
      let y: number;
      if (s.k < 0.25) y = s.from.y + (s.top - s.from.y) * ease(s.k / 0.25);
      else if (s.k > 0.75) y = s.top + (s.to.y - s.top) * ease((s.k - 0.75) / 0.25);
      else y = s.top;
      return { x, y };
    }) as [XY, XY];
    const knees = feet.map((f, i) => legIK(hips[i], f, LEG.l1, LEG.l2, true).knee) as [XY, XY];
    frames.push({
      body,
      hips,
      feet,
      knees,
      swinging: [!!legs[0].swing, !!legs[1].swing],
      targets: [legs[0].swing?.to ?? null, legs[1].swing?.to ?? null],
      placed: footholds.length,
    });

    if (stuck) {
      outcome = { ok: false, message: "stuck: no foothold within reach", at: frames.length - 1 };
      break;
    }
    if (body >= END_X) {
      outcome = { ok: true, message: "made it across", at: frames.length - 1 };
      break;
    }
    for (const l of legs) {
      if (!l.swing) continue;
      l.swing.k += SIM_DT / SWING_T;
      if (l.swing.k >= 1) {
        l.foot = l.swing.to;
        footholds.push(l.foot);
        l.swing = null;
      }
    }
    if (!held) body += speed * SIM_DT;
  }
  return { frames, outcome, footholds };
}
