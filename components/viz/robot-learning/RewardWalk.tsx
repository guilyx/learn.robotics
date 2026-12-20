"use client";

import { useState } from "react";
import { HatchDefs, Label, Readout, RobotGlyph, VizButton, VizFrame, useReadableFontSize, useSvgIds } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { ACTIONS, ROWS, START, baseGrid, envStep, type RC } from "./gridworld";
import { CELL, CellBase, Charger, GRID_H, GridLines, centre, cellX, cellY } from "./GridParts";

/**
 * Drive the robot yourself, one move at a time. Every move earns a reward; the episode ends at
 * the charger, in a pit, or when the battery runs out. With `gamma`, each reward is also shown
 * discounted by γ^t, and the return is the discounted sum.
 */

const W = 560;
const H = GRID_H + 24;
const REWARDS = { goal: 10, pit: -10, step: -1 };
const BATTERY = 30; // moves before the episode times out
const HEADINGS = [Math.PI / 2, 0, -Math.PI / 2, Math.PI]; // up, right, down, left as world angles

type Move = { a: number; reward: number };

export function RewardWalk({ gamma }: { gamma?: number }) {
  const g = Number(gamma ?? 1);
  const discounted = gamma !== undefined;
  const grid = baseGrid();
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12);
  const [s, setS] = useState<RC>(START);
  const [moves, setMoves] = useState<Move[]>([]);
  const [heading, setHeading] = useState(Math.PI / 2);
  const [end, setEnd] = useState<null | "goal" | "pit" | "battery">(null);

  const total = moves.reduce((acc, m, t) => acc + m.reward * Math.pow(g, t), 0);

  const act = (a: number) => {
    if (end) return;
    const o = envStep(grid, s, a, REWARDS);
    const next = [...moves, { a, reward: o.reward }];
    setMoves(next);
    setHeading(HEADINGS[a]);
    setS(o.s);
    if (o.done) setEnd(grid[o.s.r][o.s.c] === "goal" ? "goal" : "pit");
    else if (next.length >= BATTERY) setEnd("battery");
  };
  const reset = () => {
    setS(START);
    setMoves([]);
    setHeading(Math.PI / 2);
    setEnd(null);
  };

  // tap a neighbouring cell to move there
  const tap = (r: number, c: number) => {
    const dr = r - s.r;
    const dc = c - s.c;
    const a = ACTIONS.findIndex((m) => m.dr === dr && m.dc === dc);
    if (a >= 0) act(a);
  };

  const p = centre(s);
  const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2)).replace("-", "−");
  const message =
    end === "goal" ? "Charged. Episode over." : end === "pit" ? "Fell in a pit. Episode over." : end === "battery" ? "Battery flat. Episode over." : null;

  return (
    <VizFrame
      title="Drive the robot to its charger"
      hint="Use the arrows, or tap a cell next to the robot"
      readouts={
        <>
          <Readout label="moves" value={moves.length} />
          <Readout label="last reward" value={moves.length ? fmt(moves[moves.length - 1].reward) : "–"} color={moves.length ? (moves[moves.length - 1].reward > 0 ? C.a : C.b) : C.ink3} />
          <Readout label={discounted ? `discounted return (γ = ${g})` : "return so far"} value={fmt(total)} color={C.signal} big />
        </>
      }
      controls={
        <>
          <div className="flex flex-wrap items-end gap-2">
            {[3, 0, 2, 1].map((a) => (
              <VizButton key={a} onClick={() => act(a)} disabled={!!end} className="w-12 text-base">
                <span className="sr-only">{ACTIONS[a].name}</span>
                <span aria-hidden>{["↑", "→", "↓", "←"][a]}</span>
              </VizButton>
            ))}
          </div>
          <div className="flex items-end gap-2 sm:justify-end">
            <VizButton variant={end ? "primary" : "ghost"} onClick={reset}>
              New episode
            </VizButton>
          </div>
        </>
      }
      caption={
        <span>
          Every move costs <span className="font-mono" style={{ color: C.b }}>−1</span> (battery), except the move that ends the
          episode: onto the charger pays <span className="font-mono" style={{ color: C.a }}>+10</span>, into a pit{" "}
          <span className="font-mono" style={{ color: C.b }}>−10</span>.
        </span>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A warehouse floor grid with a robot, shelves, pits and a charger">
        <HatchDefs id={ids.hatch} />
        {grid.map((row, r) =>
          row.map((cell, c) => (
            <g key={`${r}-${c}`} onClick={() => tap(r, c)} style={{ cursor: "pointer" }}>
              <CellBase cell={cell} r={r} c={c} hatchId={ids.hatch} />
            </g>
          )),
        )}
        <GridLines />
        <g ref={fsRef} pointerEvents="none">
          {grid.map((row, r) =>
            row.map((cell, c) =>
              cell === "goal" ? (
                <Charger key={`g${r}${c}`} x={cellX(c) + CELL / 2} y={cellY(r) + CELL / 2} />
              ) : cell === "pit" ? (
                <text key={`p${r}${c}`} x={cellX(c) + CELL / 2} y={cellY(r) + CELL / 2 + fs * 0.35} textAnchor="middle" fontSize={fs} fontWeight={600} fontFamily="var(--font-geist-mono), monospace" fill={C.b}>
                  −10
                </text>
              ) : null,
            ),
          )}
          {/* the path driven so far */}
          {moves.length > 0 && (
            <path
              d={(() => {
                let q = START;
                const pts = [centre(q)];
                for (const m of moves) {
                  q = envStep(grid, q, m.a, REWARDS).s;
                  pts.push(centre(q));
                }
                return pts.map((pt, i) => `${i ? "L" : "M"}${pt.x} ${pt.y}`).join(" ");
              })()}
              fill="none"
              stroke={C.signal}
              strokeWidth={2.4}
              strokeDasharray="5 5"
              strokeLinejoin="round"
            />
          )}
          <Label x={cellX(START.c) + CELL / 2} y={cellY(ROWS - 1) + CELL - 6} color={C.ink3} size={fs * 0.85}>
            start
          </Label>
        </g>
        <RobotGlyph x={p.x} y={p.y} theta={heading} r={15} />
        {message && (
          <g pointerEvents="none">
            <rect x={W / 2 - 150} y={H / 2 - 24} width={300} height={44} rx={22} fill={C.surface} stroke={end === "goal" ? C.a : C.b} strokeWidth={1.8} />
            <text x={W / 2} y={H / 2 + 4} textAnchor="middle" fontSize={Math.max(15, fs * 1.1)} fontWeight={600} fill={end === "goal" ? C.a : C.b}>
              {message}
            </text>
          </g>
        )}
      </svg>
      {/* the reward tape */}
      <div className="border-t border-line px-5 py-3">
        <p className="mb-2 text-xs text-ink-3">
          {discounted ? "Rewards so far, each multiplied by γ raised to how many moves came before it:" : "Rewards so far:"}
        </p>
        <div className="flex min-h-9 flex-wrap gap-1.5 font-mono text-[13px] tabular-nums">
          {moves.length === 0 && <span className="text-ink-3">no moves yet</span>}
          {moves.map((m, t) => (
            <span
              key={t}
              className="flex flex-col items-center rounded-lg border px-2 py-1 leading-tight"
              style={{ borderColor: m.reward > 0 ? C.a : C.line }}
            >
              <span style={{ color: m.reward > 0 ? C.a : C.b }}>{fmt(m.reward)}</span>
              {discounted && <span className="text-[11px] text-ink-3">×{Math.pow(g, t).toFixed(2)}</span>}
            </span>
          ))}
        </div>
      </div>
    </VizFrame>
  );
}
