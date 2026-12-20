/**
 * A tiny navigation stack for the NavStack visual: a static map, a costmap with an obstacle
 * layer fed by a 3 m range sensor, a global A* planner that re-plans once a second, a DWA local
 * planner that runs ten times a second, and a behaviour tree that runs recovery behaviours when
 * planning fails. Pure functions on a mutable state object; deterministic.
 */

import { wrapAngle, type Pose, type Rect, type Vec } from "@/lib/sim";
import {
  INSCRIBED,
  astarCost,
  cellAt,
  cellCentre,
  closestIndex,
  costmapFrom,
  distanceMap,
  dwaDecide,
  lookaheadIndex,
  rasterise,
  type Circle,
  type DwaConfig,
} from "./nav";

export const NAV_W = 14;
export const NAV_H = 5;
export const NAV_RES = 0.2;
const COLS = NAV_W / NAV_RES;
const ROWS = NAV_H / NAV_RES;
export const NAV_BLOCK: Rect = { x0: 3.6, y0: 1.4, x1: 10.4, y1: 3.2 };
export const NAV_WALLS: Rect[] = [
  { x0: 0, y0: 0, x1: NAV_W, y1: NAV_RES },
  { x0: 0, y0: NAV_H - NAV_RES, x1: NAV_W, y1: NAV_H },
  { x0: 0, y0: 0, x1: NAV_RES, y1: NAV_H },
  { x0: NAV_W - NAV_RES, y0: 0, x1: NAV_W, y1: NAV_H },
];
export const NAV_START: Pose = { x: 1.2, y: 4.0, theta: 0 };
export const NAV_GOAL: Vec = { x: 12.8, y: 4.0 };
export const SENSOR_RANGE = 3;
const ROBOT_R = 0.25;
const MARGIN = 0.45;
const SCALING = 4;
const WEIGHT = 3;
const REPLAN = 1.0; // s: the global planner runs once a second
const CONTROL = 0.1; // s: the local planner runs ten times a second
const STEP = 0.05;

export const NAV_DWA: DwaConfig = {
  vMax: 0.7,
  wMax: 1.5,
  aV: 1.0,
  aW: 4.0,
  period: CONTROL,
  horizon: 1.6,
  simDt: 0.1,
  nV: 5,
  nW: 11,
  robotR: ROBOT_R,
  clearCap: 0.5,
  goalTol: 0.3,
};

export type Scenario = "clear" | "person" | "pallet" | "boxed";
export type Layer = "sensors" | "map" | "loc" | "bt" | "global" | "local" | "motors" | "recovery";
export type Tone = "info" | "good" | "warn" | "bad" | "quiet";

export interface Dyn {
  id: string;
  label: string;
  circle?: Circle;
  rect?: Rect;
  /** In the costmap's obstacle layer. */
  seen: boolean;
  /** Removed from the world (someone moved it). */
  goneAt: number | null;
  /** Not yet in the world. */
  hidden: boolean;
}

export interface NavEvent {
  t: number;
  layer: Layer;
  text: string;
  tone: Tone;
}

export interface NavState {
  scenario: Scenario;
  t: number;
  pose: Pose;
  v: number;
  w: number;
  dyn: Dyn[];
  triggered: boolean;
  cost: Uint8Array;
  costVersion: number;
  path: Vec[] | null;
  pathIdx: number;
  route: "upper" | "lower" | null;
  lastPlan: number;
  mode: "follow" | "recovery" | "arrived" | "failed";
  rec: { stage: number; t0: number; turned: number } | null;
  holdSensing: number;
  arc: Pose[];
  localStatus: string;
  btStatus: string;
  globalStatus: string;
  recoveryStatus: string;
  active: Record<Layer, { t: number; tone: Tone }>;
  events: NavEvent[];
  minClear: number;
  /** A new obstacle was sensed since the last plan. */
  fresh: string | null;
}

const STATIC = rasterise(COLS, ROWS, NAV_RES, [NAV_BLOCK]);
const STATIC_RECTS = [NAV_BLOCK, ...NAV_WALLS];

export const navGrid = { cols: COLS, rows: ROWS, res: NAV_RES };

function rectGap(p: Vec, r: Rect) {
  const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1);
  const dy = Math.max(r.y0 - p.y, 0, p.y - r.y1);
  if (dx === 0 && dy === 0) return -Math.min(p.x - r.x0, r.x1 - p.x, p.y - r.y0, r.y1 - p.y);
  return Math.hypot(dx, dy);
}
const dynGap = (p: Vec, o: Dyn) => (o.circle ? Math.hypot(p.x - o.circle.x, p.y - o.circle.y) - o.circle.r : rectGap(p, o.rect!));
const present = (o: Dyn, t: number) => !o.hidden && (o.goneAt === null || t < o.goneAt);

function scenarioObstacles(s: Scenario): Dyn[] {
  const mk = (id: string, label: string, shape: { circle?: Circle; rect?: Rect }): Dyn => ({ id, label, ...shape, seen: false, goneAt: null, hidden: true });
  if (s === "person") return [mk("person", "person", { circle: { x: 6.8, y: 4.25, r: 0.3 } })];
  if (s === "pallet") return [mk("pallet", "pallet", { rect: { x0: 6.4, y0: 3.2, x1: 7.0, y1: 4.8 } })];
  if (s === "boxed")
    return [
      mk("pallet", "pallet", { rect: { x0: 7.2, y0: 3.2, x1: 7.8, y1: 4.8 } }),
      mk("cart", "cart", { rect: { x0: 3.7, y0: 3.2, x1: 4.2, y1: 4.8 } }),
    ];
  return [];
}

function buildCost(st: NavState) {
  const occ = STATIC.occ.slice();
  const g = { ...STATIC, occ };
  for (const o of st.dyn) {
    if (!o.seen) continue;
    for (let i = 0; i < occ.length; i++) {
      const c = cellCentre(g, i);
      if (o.circle ? Math.hypot(c.x - o.circle.x, c.y - o.circle.y) < o.circle.r : c.x > o.rect!.x0 && c.x < o.rect!.x1 && c.y > o.rect!.y0 && c.y < o.rect!.y1) occ[i] = 1;
    }
  }
  const d = distanceMap(g, true);
  st.cost = costmapFrom(d, occ, ROBOT_R, MARGIN, SCALING);
  st.costVersion++;
}

function log(st: NavState, layer: Layer, text: string, tone: Tone = "info") {
  st.events.push({ t: st.t, layer, text, tone });
  st.active[layer] = { t: st.t, tone };
}

/** Plan from the robot to the goal on the current costmap. */
function plan(st: NavState) {
  let s = cellAt(navGrid, st.pose);
  if (st.cost[s] >= INSCRIBED) {
    // start from the cheapest nearby cell if the robot's own cell looks blocked
    let best = -1;
    const r0 = Math.floor(s / COLS);
    const c0 = s % COLS;
    for (let dr = -2; dr <= 2; dr++)
      for (let dc = -2; dc <= 2; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= ROWS || c >= COLS) continue;
        const i = r * COLS + c;
        if (st.cost[i] < INSCRIBED && (best < 0 || st.cost[i] < st.cost[best])) best = i;
      }
    if (best >= 0) s = best;
  }
  const g = cellAt(navGrid, NAV_GOAL);
  const cells = astarCost(navGrid, st.cost, s, g, WEIGHT);
  st.lastPlan = st.t;
  if (!cells) return null;
  const pts = cells.map((i) => cellCentre(navGrid, i));
  pts[pts.length - 1] = NAV_GOAL;
  return pts;
}

/** Which aisle the rest of a path uses to pass the central block (null once past it). */
function routeOf(p: Vec[]): "upper" | "lower" | null {
  const band = p.filter((q) => q.x > NAV_BLOCK.x0 + 0.5 && q.x < NAV_BLOCK.x1 - 0.5);
  if (!band.length) return null;
  return band.some((q) => q.y < NAV_BLOCK.y0) ? "lower" : "upper";
}

export function initNav(scenario: Scenario): NavState {
  const st: NavState = {
    scenario,
    t: 0,
    pose: { ...NAV_START },
    v: 0,
    w: 0,
    dyn: scenarioObstacles(scenario),
    triggered: false,
    cost: new Uint8Array(0),
    costVersion: 0,
    path: null,
    pathIdx: 0,
    route: null,
    lastPlan: 0,
    mode: "follow",
    rec: null,
    holdSensing: -1,
    arc: [],
    localStatus: "following the path",
    btStatus: "navigate to the goal",
    globalStatus: "",
    recoveryStatus: "idle",
    active: {
      sensors: { t: -9, tone: "info" },
      map: { t: -9, tone: "info" },
      loc: { t: -9, tone: "info" },
      bt: { t: -9, tone: "info" },
      global: { t: -9, tone: "info" },
      local: { t: -9, tone: "info" },
      motors: { t: -9, tone: "info" },
      recovery: { t: -9, tone: "info" },
    },
    events: [],
    minClear: Infinity,
    fresh: null,
  };
  buildCost(st);
  st.path = plan(st);
  st.route = st.path ? routeOf(st.path) : null;
  st.globalStatus = "route along the top aisle";
  log(st, "global", "Global planner: route along the top aisle", "info");
  return st;
}

/** Distance from a point to anything the local planner can see (walls and sensed obstacles). */
function localGap(st: NavState) {
  const visible = st.dyn.filter((o) => o.seen && present(o, st.t));
  return (p: Vec) => {
    let d = Infinity;
    for (const r of STATIC_RECTS) d = Math.min(d, rectGap(p, r));
    for (const o of visible) d = Math.min(d, dynGap(p, o));
    return d;
  };
}

/** True distance from the robot's edge to anything in the world. */
export function trueClearance(st: NavState) {
  let d = Infinity;
  for (const r of STATIC_RECTS) d = Math.min(d, rectGap(st.pose, r));
  for (const o of st.dyn) if (present(o, st.t)) d = Math.min(d, dynGap(st.pose, o));
  return d - ROBOT_R;
}

function sense(st: NavState) {
  let changed = false;
  for (const o of st.dyn) {
    const inRange = dynGap(st.pose, o) < SENSOR_RANGE;
    if (!inRange) continue;
    const there = present(o, st.t);
    if (there && !o.seen && st.t >= st.holdSensing) {
      o.seen = true;
      changed = true;
      if (st.mode === "follow") st.fresh = o.label;
      log(st, "sensors", `Lidar: ${o.label} spotted, added to the costmap`, "warn");
    } else if (!there && o.seen) {
      o.seen = false;
      changed = true;
      log(st, "sensors", `Lidar: the ${o.label} has gone`, "good");
    }
  }
  if (changed) buildCost(st);
}

function replan(st: NavState) {
  const p = plan(st);
  if (!p) {
    st.path = null;
    st.arc = [];
    st.globalStatus = "no route to the goal";
    log(st, "global", "Global planner: no route to the goal", "bad");
    return false;
  }
  const route = routeOf(p) ?? st.route;
  st.path = p;
  st.pathIdx = closestIndex(p, st.pose);
  if (route !== st.route) {
    st.globalStatus = route === "lower" ? "new route: the bottom aisle" : "route along the top aisle";
    log(st, "global", `Global planner: new route through the ${route === "lower" ? "bottom" : "top"} aisle`, "warn");
  } else if (st.fresh) {
    st.globalStatus = `path bent round the ${st.fresh}`;
    log(st, "global", `Global planner: path bent round the ${st.fresh}`, "warn");
  } else {
    st.globalStatus = `re-planned at ${st.t.toFixed(0)} s: same route`;
    st.active.global = { t: st.t, tone: "quiet" };
  }
  st.fresh = null;
  st.route = route;
  return true;
}

function startRecovery(st: NavState) {
  st.mode = "recovery";
  st.rec = { stage: 0, t0: st.t, turned: 0 };
  st.v = 0;
  st.w = 0;
  st.btStatus = "planning failed: recover";
  log(st, "bt", "Behaviour tree: planning failed, start recovery", "bad");
  // stage 0: clear the costmaps (forget the obstacle layer)
  for (const o of st.dyn) o.seen = false;
  buildCost(st);
  st.holdSensing = st.t + 0.8;
  st.recoveryStatus = "clearing the costmaps";
  log(st, "recovery", "Recovery 1: clear the costmaps", "warn");
}

function control(st: NavState) {
  if (!st.path) return;
  const p = st.path;
  st.pathIdx = closestIndex(p, st.pose, st.pathIdx, st.pathIdx + 15);
  const k = lookaheadIndex(p, st.pose, 1.0, st.pathIdx);
  const carrot = p[k];
  const bearing = wrapAngle(Math.atan2(carrot.y - st.pose.y, carrot.x - st.pose.x) - st.pose.theta);
  if (Math.abs(bearing) > 1.0) {
    st.v = 0;
    st.w = Math.sign(bearing) * 1.2;
    st.arc = [];
    if (st.localStatus !== "turning to face the path") log(st, "local", "Local planner: turning on the spot to face the path", "info");
    st.localStatus = "turning to face the path";
    st.active.local = { t: st.t, tone: "info" };
    return;
  }
  const gap = localGap(st);
  const d = dwaDecide(st.pose, st.v, st.w, carrot, gap, { progress: 1, clearance: 1, speed: 1 }, NAV_DWA);
  // Is a sensed obstacle changing the decision? Compare with the walls alone.
  const plain = st.dyn.some((o) => o.seen && present(o, st.t))
    ? dwaDecide(st.pose, st.v, st.w, carrot, (q) => Math.min(...STATIC_RECTS.map((r) => rectGap(q, r))), { progress: 1, clearance: 1, speed: 1 }, NAV_DWA)
    : d;
  const pb = plain.best >= 0 ? plain.cands[plain.best] : null;
  if (d.best < 0) {
    st.v = Math.max(0, st.v - NAV_DWA.aV * CONTROL);
    st.w = 0;
    st.arc = [];
    if (st.localStatus !== "blocked: braking") log(st, "local", "Local planner: no safe arc, braking", "bad");
    st.localStatus = "blocked: braking";
    st.active.local = { t: st.t, tone: "bad" };
    return;
  }
  const c = d.cands[d.best];
  st.v = c.v;
  st.w = c.w;
  st.arc = c.traj;
  if (pb && (Math.abs(pb.w - c.w) > 0.05 || Math.abs(pb.v - c.v) > 0.05)) {
    if (st.localStatus !== "steering round an obstacle") log(st, "local", "Local planner: steering round the obstacle", "warn");
    st.localStatus = "steering round an obstacle";
    st.active.local = { t: st.t, tone: "warn" };
  } else st.localStatus = "following the path";
}

function recovery(st: NavState) {
  const r = st.rec!;
  const el = st.t - r.t0;
  if (r.stage === 0 && el >= 1.0) {
    if (replan(st)) return endRecovery(st);
    r.stage = 1;
    r.t0 = st.t;
    r.turned = 0;
    st.recoveryStatus = "spinning in place";
    log(st, "recovery", "Recovery 2: spin a quarter turn to look around", "warn");
  } else if (r.stage === 1) {
    if (r.turned < Math.PI / 2) {
      st.w = 1.0;
      st.v = 0;
      r.turned += 1.0 * STEP;
    } else {
      st.w = 0;
      if (replan(st)) return endRecovery(st);
      r.stage = 2;
      r.t0 = st.t;
      st.recoveryStatus = "waiting";
      log(st, "recovery", "Recovery 3: wait for things to change", "warn");
      if (st.scenario === "boxed") {
        const cart = st.dyn.find((o) => o.id === "cart");
        if (cart) cart.goneAt = st.t + 1.5;
      }
    }
  } else if (r.stage === 2 && el >= 3.0) {
    if (replan(st)) return endRecovery(st);
    st.mode = "failed";
    st.recoveryStatus = "out of ideas";
    st.btStatus = "goal failed: ask for help";
    log(st, "bt", "Behaviour tree: recovery failed, goal aborted", "bad");
  }
}

function endRecovery(st: NavState) {
  st.mode = "follow";
  st.rec = null;
  st.recoveryStatus = "idle";
  st.btStatus = "navigate to the goal";
  log(st, "bt", "Behaviour tree: path found, back to following it", "good");
}

/** Advance the simulation by one fixed step (0.05 s). */
export function stepNav(st: NavState) {
  if (st.mode === "arrived" || st.mode === "failed") return;
  const ticks = Math.round(st.t / STEP);
  // scenario trigger
  if (!st.triggered) {
    const at = st.scenario === "pallet" ? 3.0 : 5.0;
    if (st.scenario !== "clear" && st.pose.x > at) {
      st.triggered = true;
      for (const o of st.dyn) o.hidden = false;
      const what = st.scenario === "person" ? "Someone steps into the aisle" : st.scenario === "pallet" ? "A pallet is left across the aisle" : "A pallet ahead, a cart parked behind";
      st.events.push({ t: st.t, layer: "map", text: what, tone: "info" });
    }
  }
  sense(st);
  if (st.mode === "follow") {
    if (ticks % Math.round(REPLAN / STEP) === 0 && st.t > 0) {
      if (!replan(st)) startRecovery(st);
    }
    if (st.mode === "follow" && ticks % Math.round(CONTROL / STEP) === 0) control(st);
  } else if (st.mode === "recovery") recovery(st);

  st.pose = {
    x: st.pose.x + st.v * Math.cos(st.pose.theta) * STEP,
    y: st.pose.y + st.v * Math.sin(st.pose.theta) * STEP,
    theta: wrapAngle(st.pose.theta + st.w * STEP),
  };
  st.t += STEP;
  st.minClear = Math.min(st.minClear, trueClearance(st));
  if (Math.hypot(NAV_GOAL.x - st.pose.x, NAV_GOAL.y - st.pose.y) < 0.2) {
    st.mode = "arrived";
    st.v = 0;
    st.w = 0;
    st.arc = [];
    st.btStatus = "goal reached";
    st.localStatus = "stopped";
    log(st, "bt", `Behaviour tree: goal reached after ${st.t.toFixed(0)} s`, "good");
  }
}

export const NAV_STEP = STEP;
