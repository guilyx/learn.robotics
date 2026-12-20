/**
 * A small warehouse floor as a gridworld, shared by the "learning by trial" and "Q-learning"
 * visuals. Pure maths, no React: value iteration, greedy policies and a tabular Q-learner.
 *
 * Rows count down from the top (row 0 is the top of the drawing), columns count right.
 * A move into a shelf or off the floor leaves the robot where it is. Landing on the charger or
 * in a pit ends the episode and pays that cell's reward instead of the step reward.
 */

import { rng } from "@/lib/data";

export type Cell = "floor" | "shelf" | "pit" | "goal";
export type Grid = Cell[][];
export type Rewards = { goal: number; pit: number; step: number };
export type RC = { r: number; c: number };

export const ROWS = 5;
export const COLS = 7;
export const START: RC = { r: 4, c: 0 };

/** Up, right, down, left. Ties between equally good actions go to the first in this order. */
export const ACTIONS = [
  { dr: -1, dc: 0, name: "up" },
  { dr: 0, dc: 1, name: "right" },
  { dr: 1, dc: 0, name: "down" },
  { dr: 0, dc: -1, name: "left" },
] as const;

const MAP = [
  "......G", //
  ".##.P..",
  "....#..",
  ".P#...P",
  "S...P..",
];

export function baseGrid(): Grid {
  return MAP.map((row) =>
    [...row].map((ch): Cell => (ch === "#" ? "shelf" : ch === "P" ? "pit" : ch === "G" ? "goal" : "floor")),
  );
}

export const isTerminal = (g: Grid, s: RC) => g[s.r][s.c] === "goal" || g[s.r][s.c] === "pit";

/** One move in the world: where you land, what you're paid, and whether the episode is over. */
export function envStep(g: Grid, s: RC, a: number, R: Rewards) {
  const r = s.r + ACTIONS[a].dr;
  const c = s.c + ACTIONS[a].dc;
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS || g[r][c] === "shelf") return { s: s, reward: R.step, done: false };
  const cell = g[r][c];
  if (cell === "goal") return { s: { r, c }, reward: R.goal, done: true };
  if (cell === "pit") return { s: { r, c }, reward: R.pit, done: true };
  return { s: { r, c }, reward: R.step, done: false };
}

/** Value iteration: V(s) = max over a of [reward + γ V(next)], with V = 0 after the episode ends. */
export function valueIteration(g: Grid, R: Rewards, gamma: number) {
  let V = Array.from({ length: ROWS }, () => new Array<number>(COLS).fill(0));
  for (let it = 0; it < 5000; it++) {
    let delta = 0;
    const next = V.map((row) => row.slice());
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        if (g[r][c] !== "floor") continue;
        let best = -Infinity;
        for (let a = 0; a < 4; a++) {
          const o = envStep(g, { r, c }, a, R);
          best = Math.max(best, o.reward + (o.done ? 0 : gamma * V[o.s.r][o.s.c]));
        }
        next[r][c] = best;
        delta = Math.max(delta, Math.abs(best - V[r][c]));
      }
    V = next;
    if (delta < 1e-7) break;
  }
  return V;
}

/** The greedy action in a floor cell, given state values. */
export function greedyFromV(g: Grid, V: number[][], R: Rewards, gamma: number, s: RC) {
  let best = -Infinity;
  let arg = 0;
  for (let a = 0; a < 4; a++) {
    const o = envStep(g, s, a, R);
    const q = o.reward + (o.done ? 0 : gamma * V[o.s.r][o.s.c]);
    if (q > best + 1e-9) {
      best = q;
      arg = a;
    }
  }
  return arg;
}

export type Outcome = { kind: "goal" | "pit" | "loops"; path: RC[] };

/** Follow a policy from a start cell until the episode ends or the robot repeats itself. */
export function rollout(g: Grid, policy: (s: RC) => number, R: Rewards, start: RC = START, maxSteps = 60): Outcome {
  let s = start;
  const path: RC[] = [s];
  const seen = new Set<string>([`${s.r},${s.c}`]);
  for (let k = 0; k < maxSteps; k++) {
    const o = envStep(g, s, policy(s), R);
    s = o.s;
    path.push(s);
    if (o.done) return { kind: g[s.r][s.c] === "goal" ? "goal" : "pit", path };
    const key = `${s.r},${s.c}`;
    if (seen.has(key)) return { kind: "loops", path };
    seen.add(key);
  }
  return { kind: "loops", path };
}

/* ───────────── tabular Q-learning ───────────── */

export const MAX_EPISODE_STEPS = 100;

export type QState = {
  Q: Float64Array; // ROWS × COLS × 4
  s: RC;
  episode: number; // episodes finished
  t: number; // steps in this episode
  ret: number; // return so far in this episode
  returns: number[]; // return of every finished episode
  ends: ("goal" | "pit" | "timeout")[];
  last: { s: RC; a: number; reward: number; s2: RC; done: boolean; explored: boolean } | null;
};

export const qIndex = (s: RC, a: number) => (s.r * COLS + s.c) * 4 + a;

export function newQ(): QState {
  return { Q: new Float64Array(ROWS * COLS * 4), s: START, episode: 0, t: 0, ret: 0, returns: [], ends: [], last: null };
}

/** Best action by Q, ties broken at random (so early on, with every Q at 0, it doesn't always pick "up"). */
export function argmaxQ(Q: Float64Array, s: RC, rand: () => number) {
  let best = -Infinity;
  let ties: number[] = [];
  for (let a = 0; a < 4; a++) {
    const q = Q[qIndex(s, a)];
    if (q > best + 1e-9) {
      best = q;
      ties = [a];
    } else if (Math.abs(q - best) <= 1e-9) ties.push(a);
  }
  return ties.length === 1 ? ties[0] : ties[Math.floor(rand() * ties.length)];
}

export const maxQ = (Q: Float64Array, s: RC) =>
  Math.max(Q[qIndex(s, 0)], Q[qIndex(s, 1)], Q[qIndex(s, 2)], Q[qIndex(s, 3)]);

/** A seeded learner. `step` mutates the state in place (cheap enough to run thousands per frame). */
export function makeLearner(seed = 7) {
  const rand = rng(seed);
  const st = newQ();
  function step(g: Grid, R: Rewards, gamma: number, alpha: number, eps: number) {
    const s = st.s;
    const explored = rand() < eps;
    const a = explored ? Math.floor(rand() * 4) : argmaxQ(st.Q, s, rand);
    const o = envStep(g, s, a, R);
    const target = o.reward + (o.done ? 0 : gamma * maxQ(st.Q, o.s));
    const i = qIndex(s, a);
    st.Q[i] += alpha * (target - st.Q[i]);
    st.ret += o.reward;
    st.t++;
    st.last = { s, a, reward: o.reward, s2: o.s, done: o.done, explored };
    st.s = o.s;
    if (o.done || st.t >= MAX_EPISODE_STEPS) {
      st.returns.push(st.ret);
      st.ends.push(o.done ? (g[o.s.r][o.s.c] === "goal" ? "goal" : "pit") : "timeout");
      st.episode++;
      st.s = START;
      st.t = 0;
      st.ret = 0;
      return true; // an episode just ended
    }
    return false;
  }
  function runEpisodes(n: number, g: Grid, R: Rewards, gamma: number, alpha: number, eps: number) {
    let done = 0;
    let guard = 0;
    while (done < n && guard++ < n * (MAX_EPISODE_STEPS + 1)) if (step(g, R, gamma, alpha, eps)) done++;
  }
  return { st, step, runEpisodes, rand };
}
