"use client";

import { useMemo, useState } from "react";
import {
  HatchDefs,
  Label,
  Legend,
  Obstacle,
  Readout,
  Segmented,
  Slider,
  VizFrame,
  scaleLinear,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import type { Rect } from "@/lib/sim";
import { GoalTarget, RobotDisc, polyline } from "./parts";
import {
  INSCRIBED,
  LETHAL,
  astarCost,
  cellAt,
  cellCentre,
  costmapFrom,
  distanceMap,
  pathLength,
  rasterise,
} from "./nav";

/**
 * A corner of a warehouse as a 10 cm grid. Plan on the raw occupancy grid and the robot's body
 * scrapes the shelves; plan on a costmap (obstacles grown by the robot's radius, then inflated
 * with a cost that fades with distance) and the route keeps its distance, or goes the long way
 * round when a gap is too narrow.
 */

export const WAREHOUSE_SHELVES: Rect[] = [
  { x0: 0, y0: 1.6, x1: 2.9, y1: 2.2 },
  { x0: 3.6, y0: 1.6, x1: 5.6, y1: 2.2 },
  { x0: 4.2, y0: 0, x1: 4.8, y1: 0.6 },
  { x0: 4.4, y0: 3.2, x1: 5.0, y1: 3.6 },
];
const COLS = 68;
const ROWS = 36;
const RES = 0.1;
const FW = COLS * RES;
const FH = ROWS * RES;
const WALLS: Rect[] = [
  { x0: 0, y0: 0, x1: FW, y1: RES },
  { x0: 0, y0: FH - RES, x1: FW, y1: FH },
  { x0: 0, y0: 0, x1: RES, y1: FH },
  { x0: FW - RES, y0: 0, x1: FW, y1: FH },
];
const START = { x: 1.0, y: 0.8 };
const GOAL = { x: 1.0, y: 2.9 };
const SCALING = 4; // per metre: how fast the inflated cost fades
const WEIGHT = 3; // how much the planner minds cost

const W = 560;
const PX = 80; // pixels per metre = 8 px per cell
const X0 = (W - COLS * 8) / 2;
const Y0 = 8;
const H = Y0 * 2 + ROWS * 8;
const SX = scaleLinear([0, FW], [X0, X0 + FW * PX]);
const SY = scaleLinear([0, FH], [Y0 + FH * PX, Y0]);
const sx = SX;
const sy = SY;

const GRID = rasterise(COLS, ROWS, RES, WAREHOUSE_SHELVES);
const DIST = distanceMap(GRID, true);
const S = cellAt(GRID, START);
const G = cellAt(GRID, GOAL);
const ALL = [...WAREHOUSE_SHELVES, ...WALLS];

function gapTo(p: { x: number; y: number }) {
  let d = Infinity;
  for (const r of ALL) {
    const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1);
    const dy = Math.max(r.y0 - p.y, 0, p.y - r.y1);
    d = Math.min(d, Math.hypot(dx, dy));
  }
  return d;
}

/** Fill for a cost: inscribed cells solid-ish crimson, inflated cells fading, free cells none. */
function costFill(c: number) {
  if (c >= INSCRIBED) return mix(C.b, 0.42);
  if (c === 0) return null;
  const a = 0.05 + 0.27 * (c / (INSCRIBED - 1));
  return mix(C.b, Math.round(a * 40) / 40);
}

export function CostmapExplorer({ initialMode = "costmap", initialRadius = 0.25, initialMargin = 0.4 }: { initialMode?: "raw" | "costmap"; initialRadius?: number; initialMargin?: number }) {
  const [mode, setMode] = useState<"raw" | "costmap">(initialMode === "raw" ? "raw" : "costmap");
  const [r, setR] = useState(Number(initialRadius));
  const [margin, setMargin] = useState(Number(initialMargin));
  const ids = useSvgIds();

  const cost = useMemo(() => {
    if (mode === "raw") return Uint8Array.from(GRID.occ, (o) => (o ? LETHAL : 0));
    return costmapFrom(DIST, GRID.occ, r, margin, SCALING);
  }, [mode, r, margin]);

  const plan = useMemo(() => {
    const cells = astarCost(GRID, cost, S, G, mode === "raw" ? 0 : WEIGHT, mode === "raw" ? LETHAL : INSCRIBED);
    if (!cells) return null;
    const pts = cells.map((i) => cellCentre(GRID, i));
    const gaps = pts.map((p) => gapTo(p) - r);
    return { pts, len: pathLength(pts), gaps, closest: Math.min(...gaps) };
  }, [cost, mode, r]);

  // Runs of the path where the robot's body overlaps something.
  const hits: { x: number; y: number }[][] = [];
  if (plan) {
    let run: { x: number; y: number }[] = [];
    plan.pts.forEach((p, i) => {
      if (plan.gaps[i] < -1e-9) run.push({ x: sx(p.x), y: sy(p.y) });
      else if (run.length) {
        hits.push(run);
        run = [];
      }
    });
    if (run.length) hits.push(run);
  }
  const firstHit = hits[0]?.[Math.floor(hits[0].length / 2)];

  // Cells, merged into runs of equal colour per row so there are fewer rectangles.
  const cells = useMemo(() => {
    if (mode === "raw") return [];
    const out: { x: number; y: number; w: number; fill: string }[] = [];
    for (let row = 0; row < ROWS; row++) {
      let c = 0;
      while (c < COLS) {
        const i = row * COLS + c;
        const f = GRID.occ[i] ? null : costFill(cost[i]);
        let e = c + 1;
        while (e < COLS && !GRID.occ[row * COLS + e] && costFill(cost[row * COLS + e]) === f) e++;
        if (f) out.push({ x: X0 + c * 8, y: Y0 + row * 8, w: (e - c) * 8, fill: f });
        c = e;
      }
    }
    return out;
  }, [cost, mode]);

  const rp = r * PX;
  const pathD = plan ? polyline(plan.pts.map((p) => ({ x: sx(p.x), y: sy(p.y) }))) : "";

  return (
    <VizFrame
      title={mode === "raw" ? "Planning on the raw grid" : "Planning on a costmap"}
      hint={mode === "raw" ? "Change the robot's size" : "Change the robot's size and the margin"}
      readouts={
        plan ? (
          <>
            <Readout label="route" value={`${plan.len.toFixed(1)} m`} color={C.signal} />
            {mode === "raw" ? (
              <Readout label="robot's body" value={hits.length ? "scrapes a shelf" : "clear"} color={hits.length ? C.b : C.good} big />
            ) : (
              <Readout
                label="closest pass"
                value={`${Math.max(0, plan.closest).toFixed(2)} m from a shelf`}
                color={plan.closest < 0.08 ? C.gradInk : C.good}
                big
              />
            )}
          </>
        ) : (
          <Readout label="route" value="none: the robot doesn't fit anywhere" color={C.b} big />
        )
      }
      controls={
        <>
          <Segmented
            label="Plan on"
            options={[
              { value: "raw", label: "Raw grid" },
              { value: "costmap", label: "Costmap" },
            ]}
            value={mode}
            onChange={setMode}
          />
          <Slider label="Robot radius" value={r} min={0.1} max={0.5} step={0.05} onChange={setR} format={(v) => `${v.toFixed(2)} m`} />
          {mode === "costmap" && (
            <Slider
              label="Inflation margin (beyond the radius)"
              value={margin}
              min={0}
              max={1}
              step={0.1}
              onChange={setMargin}
              format={(v) => `${v.toFixed(1)} m`}
            />
          )}
        </>
      }
      caption={
        <Legend
          items={
            mode === "raw"
              ? [
                  { color: C.signal, label: "A* path for a point robot", shape: "line" },
                  { color: mix(C.signal, 0.3), label: "space the robot's body sweeps" },
                  { color: C.b, label: "body overlaps a shelf" },
                ]
              : [
                  { color: mix(C.b, 0.42), label: "inscribed: the centre can't go here" },
                  { color: mix(C.b, 0.18), label: "inflated: allowed, but costly" },
                  { color: C.signal, label: "A* path on the costmap", shape: "line" },
                ]
          }
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A warehouse grid with shelves, a robot, a goal and a planned path">
        <HatchDefs id={ids.hatch} />
        <rect x={X0} y={Y0} width={COLS * 8} height={ROWS * 8} fill={C.surface} />
        <g shapeRendering="crispEdges">
          {cells.map((c, k) => (
            <rect key={k} x={c.x} y={c.y} width={c.w} height={8} fill={c.fill} />
          ))}
        </g>
        {/* faint cell grid */}
        <g stroke={C.line} strokeWidth={0.5} shapeRendering="crispEdges" opacity={0.7}>
          {Array.from({ length: COLS - 1 }, (_, c) => (
            <line key={`c${c}`} x1={X0 + (c + 1) * 8} x2={X0 + (c + 1) * 8} y1={Y0} y2={Y0 + ROWS * 8} />
          ))}
          {Array.from({ length: ROWS - 1 }, (_, r0) => (
            <line key={`r${r0}`} y1={Y0 + (r0 + 1) * 8} y2={Y0 + (r0 + 1) * 8} x1={X0} x2={X0 + COLS * 8} />
          ))}
        </g>
        {ALL.map((q, i) => (
          <Obstacle key={i} {...worldRect(q, SX, SY)} hatchId={ids.hatch} stroke={C.ink3} />
        ))}

        {plan && (
          <>
            <path d={pathD} fill="none" stroke={mix(C.signal, 0.22)} strokeWidth={2 * rp} strokeLinecap="round" strokeLinejoin="round" />
            {hits.map((run, k) => (
              <path
                key={k}
                d={polyline(run.length > 1 ? run : [run[0], { x: run[0].x + 0.1, y: run[0].y }])}
                fill="none"
                stroke={mix(C.b, 0.55)}
                strokeWidth={2 * rp}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            <path d={pathD} fill="none" stroke={C.signal} strokeWidth={2.4} strokeLinejoin="round" />
          </>
        )}
        <RobotDisc x={sx(START.x)} y={sy(START.y)} theta={0} rp={rp} />
        <GoalTarget x={sx(GOAL.x)} y={sy(GOAL.y)} />
        {mode === "raw" && firstHit && (
          <Label x={firstHit.x} y={firstHit.y - rp - 8} color={C.b} weight={600} size={12}>
            scrapes!
          </Label>
        )}
        {!plan && (
          <Label x={sx(3.25)} y={sy(2.75)} color={C.b} weight={600} size={13}>
            no route fits a robot this wide
          </Label>
        )}
      </svg>
    </VizFrame>
  );
}
