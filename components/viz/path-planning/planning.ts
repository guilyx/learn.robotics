/**
 * Grid search maths shared by the path-planning visuals: grids, neighbours, BFS, Dijkstra and A*.
 * Pure functions, no React. Cells are indexed row-major (i = r * cols + c), row 0 at the top,
 * like an image or a printed map.
 *
 * Each search returns a trace (the order cells were expanded, when each was discovered) so a
 * visual can replay it one expansion at a time.
 */

export const FLOOR = 0;
export const WALL = 1;
export const CARPET = 2;
export const MUD = 3;
export type Kind = typeof FLOOR | typeof WALL | typeof CARPET | typeof MUD;

/** What it costs to drive into a cell, per unit of distance. */
export const TERRAIN_COST: Record<Kind, number> = { [FLOOR]: 1, [WALL]: Infinity, [CARPET]: 2, [MUD]: 5 };

export const SQRT2 = Math.SQRT2;

export interface Grid {
  cols: number;
  rows: number;
  cells: Kind[];
}

export type Conn = 4 | 8;
export type Heuristic = "zero" | "manhattan" | "euclidean" | "octile";

/** '.' floor, '#' wall, 'c' carpet, 'm' mud. */
export function parseGrid(rows: string[]): Grid {
  const cols = rows[0].length;
  const cells: Kind[] = [];
  for (const row of rows)
    for (const ch of row) cells.push(ch === "#" ? WALL : ch === "c" ? CARPET : ch === "m" ? MUD : FLOOR);
  return { cols, rows: rows.length, cells };
}

export const idx = (g: Grid, r: number, c: number) => r * g.cols + c;
export const rc = (g: Grid, i: number) => ({ r: Math.floor(i / g.cols), c: i % g.cols });
export const free = (g: Grid, r: number, c: number) =>
  r >= 0 && r < g.rows && c >= 0 && c < g.cols && g.cells[r * g.cols + c] !== WALL;

const STRAIGHT = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const DIAG = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/**
 * Free neighbours of cell i with the length of the move (1 or √2).
 * Diagonal moves need both cells beside them free, so the robot never clips a corner.
 */
export function neighbours(g: Grid, i: number, conn: Conn): { j: number; len: number }[] {
  const { r, c } = rc(g, i);
  const out: { j: number; len: number }[] = [];
  for (const [dr, dc] of STRAIGHT) if (free(g, r + dr, c + dc)) out.push({ j: idx(g, r + dr, c + dc), len: 1 });
  if (conn === 8)
    for (const [dr, dc] of DIAG)
      if (free(g, r + dr, c + dc) && free(g, r + dr, c) && free(g, r, c + dc))
        out.push({ j: idx(g, r + dr, c + dc), len: SQRT2 });
  return out;
}

/** Cost of the move a → b: its length times the terrain cost of the cell you drive into. */
export const moveCost = (g: Grid, j: number, len: number) => len * TERRAIN_COST[g.cells[j]];

export function heuristic(kind: Heuristic, g: Grid, a: number, b: number) {
  if (kind === "zero") return 0;
  const p = rc(g, a);
  const q = rc(g, b);
  const dr = Math.abs(p.r - q.r);
  const dc = Math.abs(p.c - q.c);
  if (kind === "manhattan") return dr + dc;
  if (kind === "euclidean") return Math.hypot(dr, dc);
  return Math.max(dr, dc) + (SQRT2 - 1) * Math.min(dr, dc);
}

export interface Trace {
  /** Cells in the order they were expanded (taken off the frontier). */
  order: number[];
  /** Expansion count at which each cell was first put on the frontier (−1 for the start, −2 never). */
  discoveredAt: Int32Array;
  /** Position of each cell in `order`, or −1 if never expanded. */
  expandedAt: Int32Array;
  /** Cost-so-far when the cell was expanded (BFS: number of steps). */
  g: Float64Array;
  parent: Int32Array;
  path: number[] | null;
  /** Cost of the path found, with the real move costs (√2 diagonals, terrain). */
  cost: number;
  /** Number of moves in the path. */
  steps: number;
}

function blankTrace(n: number) {
  return {
    order: [] as number[],
    discoveredAt: new Int32Array(n).fill(-2),
    expandedAt: new Int32Array(n).fill(-1),
    g: new Float64Array(n).fill(Infinity),
    parent: new Int32Array(n).fill(-1),
  };
}

function finish(g: Grid, t: ReturnType<typeof blankTrace>, start: number, goal: number, conn: Conn): Trace {
  let path: number[] | null = null;
  let cost = 0;
  if (t.expandedAt[goal] >= 0 || start === goal) {
    path = [goal];
    while (path[path.length - 1] !== start) path.push(t.parent[path[path.length - 1]]);
    path.reverse();
    cost = pathCost(g, path, conn);
  }
  return { ...t, path, cost, steps: path ? path.length - 1 : 0 };
}

/** Real cost of a path of neighbouring cells. */
export function pathCost(g: Grid, path: number[], conn: Conn = 8) {
  let cost = 0;
  for (let k = 1; k < path.length; k++) {
    const a = rc(g, path[k - 1]);
    const b = rc(g, path[k]);
    const len = a.r !== b.r && a.c !== b.c ? SQRT2 : 1;
    cost += moveCost(g, path[k], conn === 4 ? 1 : len);
  }
  return cost;
}

/** Breadth-first search: expands cells in rings of equal step count. */
export function bfs(g: Grid, start: number, goal: number, conn: Conn): Trace {
  const t = blankTrace(g.cells.length);
  const queue = [start];
  let head = 0;
  t.discoveredAt[start] = -1;
  t.g[start] = 0;
  while (head < queue.length) {
    const i = queue[head++];
    t.expandedAt[i] = t.order.length;
    t.order.push(i);
    if (i === goal) break;
    for (const { j } of neighbours(g, i, conn)) {
      if (t.discoveredAt[j] !== -2) continue;
      t.discoveredAt[j] = t.order.length;
      t.g[j] = t.g[i] + 1;
      t.parent[j] = i;
      queue.push(j);
    }
  }
  return finish(g, t, start, goal, conn);
}

/** A tiny binary heap of [key1, key2, seq, value]. */
class Heap {
  private a: [number, number, number, number][] = [];
  get size() {
    return this.a.length;
  }
  private less(x: [number, number, number, number], y: [number, number, number, number]) {
    if (x[0] !== y[0]) return x[0] < y[0];
    if (x[1] !== y[1]) return x[1] < y[1];
    return x[2] < y[2];
  }
  push(item: [number, number, number, number]) {
    const a = this.a;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l], a[m])) m = l;
        if (r < a.length && this.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * A* with a closed set (Dijkstra when h is "zero"). f = g + weight × h.
 * Ties in f go to the cell with the smaller h (closer to the goal), then first-in first-out.
 */
export function astar(g: Grid, start: number, goal: number, conn: Conn, h: Heuristic = "zero", weight = 1): Trace {
  const t = blankTrace(g.cells.length);
  const heap = new Heap();
  let seq = 0;
  t.g[start] = 0;
  t.discoveredAt[start] = -1;
  const hv = (i: number) => weight * heuristic(h, g, i, goal);
  heap.push([hv(start), hv(start), seq++, start]);
  const best = new Float64Array(g.cells.length).fill(Infinity);
  best[start] = 0;
  while (heap.size) {
    const [, , , i] = heap.pop();
    if (t.expandedAt[i] >= 0) continue; // a stale copy: this cell was already expanded more cheaply
    t.expandedAt[i] = t.order.length;
    t.g[i] = best[i];
    t.order.push(i);
    if (i === goal) break;
    for (const { j, len } of neighbours(g, i, conn)) {
      if (t.expandedAt[j] >= 0) continue;
      const ng = best[i] + moveCost(g, j, conn === 4 ? 1 : len);
      if (ng < best[j] - 1e-12) {
        if (t.discoveredAt[j] === -2) t.discoveredAt[j] = t.order.length;
        best[j] = ng;
        t.parent[j] = i;
        const hj = hv(j);
        heap.push([ng + hj, hj, seq++, j]);
      }
    }
  }
  return finish(g, t, start, goal, conn);
}

/** Cheapest cost from every cell to `goal` (moves are symmetric on plain floor). Infinity if unreachable. */
export function costToGo(g: Grid, goal: number, conn: Conn = 8) {
  const dist = new Float64Array(g.cells.length).fill(Infinity);
  const heap = new Heap();
  dist[goal] = 0;
  heap.push([0, 0, 0, goal]);
  let seq = 1;
  const done = new Uint8Array(g.cells.length);
  while (heap.size) {
    const [d, , , i] = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    for (const { j, len } of neighbours(g, i, conn)) {
      // reverse move j → i costs len × terrain(i)
      const nd = d + moveCost(g, i, len);
      if (nd < dist[j]) {
        dist[j] = nd;
        heap.push([nd, 0, seq++, j]);
      }
    }
  }
  return dist;
}

/** Count nodes (free cells) and edges (pairs of neighbouring free cells) of a grid's graph. */
export function graphSize(g: Grid, conn: Conn) {
  let nodes = 0;
  let edges = 0;
  for (let i = 0; i < g.cells.length; i++) {
    if (g.cells[i] === WALL) continue;
    nodes++;
    edges += neighbours(g, i, conn).length;
  }
  return { nodes, edges: edges / 2 };
}
