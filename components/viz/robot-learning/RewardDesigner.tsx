"use client";

import { useMemo, useState } from "react";
import {
  HatchDefs,
  Legend,
  Readout,
  RobotGlyph,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  useReadableFontSize,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { START, baseGrid, greedyFromV, rollout, valueIteration, type Cell, type Grid, type Rewards } from "./gridworld";
import { CELL, CellBase, Charger, GRID_H, GridLines, PolicyArrow, centre, cellX, cellY } from "./GridParts";

/**
 * Design the rewards, see what the robot would do. Value iteration computes how good every cell
 * is (its value) for the rewards you set; the arrows are the greedy policy that follows from it,
 * and the dashed line is where that policy takes the robot from the start.
 */

const W = 560;
const H = GRID_H + 24;

type Tool = "pit" | "shelf" | "goal" | "floor";

const PRESETS: Record<string, { label: string; R: Rewards; gamma: number }> = {
  sensible: { label: "Sensible", R: { goal: 10, pit: -10, step: -1 }, gamma: 0.9 },
  costly: { label: "Steps cost 3", R: { goal: 10, pit: -10, step: -3 }, gamma: 0.9 },
  paid: { label: "Paid to move", R: { goal: 10, pit: -10, step: 2 }, gamma: 0.9 },
};

export function RewardDesigner({ presets = false }: { presets?: boolean }) {
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11, 16);
  const [grid, setGrid] = useState<Grid>(baseGrid);
  const [R, setR] = useState<Rewards>(PRESETS.sensible.R);
  const [gamma, setGamma] = useState(0.9);
  const [tool, setTool] = useState<Tool>("pit");

  const V = useMemo(() => valueIteration(grid, R, gamma), [grid, R, gamma]);
  const policy = (s: { r: number; c: number }) => greedyFromV(grid, V, R, gamma, s);
  const out = useMemo(() => rollout(grid, (s) => greedyFromV(grid, V, R, gamma, s), R), [grid, V, R, gamma]);

  // colour scale: values above 0 tint orange, below 0 tint crimson
  let vmax = 1e-9;
  grid.forEach((row, r) => row.forEach((cell, c) => cell === "floor" && (vmax = Math.max(vmax, Math.abs(V[r][c])))));
  const tint = (v: number) => (v >= 0 ? mix(C.signal, 0.04 + 0.38 * (v / vmax)) : mix(C.b, 0.04 + 0.32 * (-v / vmax)));

  const edit = (r: number, c: number) => {
    if (r === START.r && c === START.c) return;
    setGrid((g) => {
      const next = g.map((row) => row.slice()) as Cell[][];
      if (tool === "goal") {
        next.forEach((row, rr) => row.forEach((cell, cc) => cell === "goal" && (next[rr][cc] = "floor")));
        next[r][c] = "goal";
      } else {
        if (g[r][c] === "goal") return g; // keep one charger
        next[r][c] = tool;
      }
      return next;
    });
  };

  const fmt = (v: number) => (Math.abs(v) < 0.05 ? "0.0" : v.toFixed(1).replace("-", "−"));
  const outcome =
    out.kind === "goal"
      ? { text: `reaches the charger in ${out.path.length - 1} moves`, color: C.good }
      : out.kind === "pit"
        ? { text: `drives into a pit after ${out.path.length - 1} moves`, color: C.b }
        : { text: "never reaches the charger", color: C.b };
  const onRoute = new Set(out.path.slice(0, -1).map((q) => `${q.r},${q.c}`));
  const sign = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : "0");

  return (
    <VizFrame
      title="Set the rewards, see the plan"
      hint={presets ? "Try the presets, then your own" : "Change the rewards · tap cells to edit the floor"}
      readouts={
        <>
          <Readout label="from the start, the robot" value={outcome.text} color={outcome.color} />
          <Readout label="value of the start" value={V[START.r][START.c].toFixed(2).replace("-", "−")} color={C.signal} big />
        </>
      }
      controls={
        <>
          {presets && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <span className="text-sm text-ink-2">Presets</span>
              <div className="flex flex-wrap gap-2">
                {Object.entries(PRESETS).map(([k, p]) => (
                  <VizButton
                    key={k}
                    onClick={() => {
                      setR(p.R);
                      setGamma(p.gamma);
                      setGrid(baseGrid());
                    }}
                  >
                    {p.label}
                  </VizButton>
                ))}
              </div>
            </div>
          )}
          <Slider label="Charger reward" value={R.goal} min={0} max={20} step={1} onChange={(v) => setR({ ...R, goal: v })} format={sign} color={C.a} />
          <Slider label="Pit reward" value={R.pit} min={-20} max={0} step={1} onChange={(v) => setR({ ...R, pit: v })} format={sign} color={C.b} />
          <Slider label="Reward for every move" value={R.step} min={-5} max={2} step={0.5} onChange={(v) => setR({ ...R, step: v })} format={sign} />
          <Slider label="Discount γ" value={gamma} min={0.5} max={0.99} step={0.01} onChange={setGamma} format={(v) => v.toFixed(2)} />
          <Segmented
            label="Tap a cell to place"
            options={[
              { value: "pit", label: "Pit" },
              { value: "shelf", label: "Shelf" },
              { value: "goal", label: "Charger" },
              { value: "floor", label: "Floor" },
            ]}
            value={tool}
            onChange={setTool}
          />
          <div className="flex items-end gap-2 sm:justify-end">
            <VizButton
              onClick={() => {
                setGrid(baseGrid());
                setR(PRESETS.sensible.R);
                setGamma(0.9);
              }}
            >
              Reset all
            </VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "best move in each cell (bold: the route from the start)", shape: "line" },
            { color: mix(C.signal, 0.45), label: "high value" },
            { color: mix(C.b, 0.36), label: "negative value" },
          ]}
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A value map and policy arrows on a warehouse floor grid">
        <HatchDefs id={ids.hatch} />
        {grid.map((row, r) =>
          row.map((cell, c) => (
            <g key={`${r}-${c}`} onClick={() => edit(r, c)} style={{ cursor: "pointer" }}>
              <CellBase cell={cell} r={r} c={c} hatchId={ids.hatch} fill={cell === "floor" ? tint(V[r][c]) : undefined} />
            </g>
          )),
        )}
        <GridLines />
        <g ref={fsRef} pointerEvents="none">
          {grid.map((row, r) =>
            row.map((cell, c) => {
              const x = cellX(c) + CELL / 2;
              const y = cellY(r) + CELL / 2;
              if (cell === "goal")
                return (
                  <g key={`t${r}${c}`}>
                    <Charger x={x} y={y - 8} size={0.75} />
                    <text x={x} y={y + 21} textAnchor="middle" fontSize={fs} fontWeight={600} fontFamily="var(--font-geist-mono), monospace" fill={C.a}>
                      {sign(R.goal)}
                    </text>
                  </g>
                );
              if (cell === "pit")
                return (
                  <text key={`t${r}${c}`} x={x} y={y + fs * 0.35} textAnchor="middle" fontSize={fs} fontWeight={600} fontFamily="var(--font-geist-mono), monospace" fill={C.b}>
                    {sign(R.pit)}
                  </text>
                );
              if (cell !== "floor") return null;
              return (
                <g key={`t${r}${c}`}>
                  {!(r === START.r && c === START.c) &&
                    (onRoute.has(`${r},${c}`) ? (
                      <PolicyArrow s={{ r, c }} a={policy({ r, c })} len={22} dy={-9} width={3} />
                    ) : (
                      <PolicyArrow s={{ r, c }} a={policy({ r, c })} len={18} dy={-9} width={2} color={mix(C.signal, 0.5)} />
                    ))}
                  <text x={x} y={cellY(r) + CELL - 8} textAnchor="middle" fontSize={fs} fontFamily="var(--font-geist-mono), monospace" fill={C.ink2}>
                    {fmt(V[r][c])}
                  </text>
                </g>
              );
            }),
          )}
        </g>
        <g pointerEvents="none">
          <RobotGlyph x={centre(START).x} y={centre(START).y - 8} theta={[Math.PI / 2, 0, -Math.PI / 2, Math.PI][policy(START)]} r={12} />
        </g>
      </svg>
    </VizFrame>
  );
}
