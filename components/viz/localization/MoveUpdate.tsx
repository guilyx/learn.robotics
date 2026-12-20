"use client";

import { useState } from "react";
import { HatchDefs, Label, Readout, Slider, VizButton, VizFrame, scaleLinear, useSvgIds } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { CELLS, DOORS, kernel, move } from "./corridor";
import { BeliefBars, CorridorStrip, W, niceMax, pct } from "./parts";

/**
 * The motion update: the robot is told to move one cell. Every bar slides one cell along and is
 * smeared by the motion noise (it might stay put, or go two). Move again and again without
 * sensing, and the belief flattens out.
 */

const H = 436;
const ROWS = { before: [36, 104], after: [236, 304] } as const;
const K_TOP = 140;
const K_BOTTOM = 192;
const STRIP_Y = 334;
const START = 2;

const spike = () => Array.from({ length: CELLS }, (_, i) => (i === START ? 1 : 0));

export function MoveUpdate({ noise0 = 0.2 }: { noise0?: number }) {
  const [before, setBefore] = useState<number[]>(spike);
  const [moved, setMoved] = useState(false);
  const [noise, setNoise] = useState(Number(noise0));
  const [count, setCount] = useState(0);
  const ids = useSvgIds();

  const k = kernel(noise);
  const after = move(before, 1, k);
  const shown = moved ? after : before;
  const yMax = niceMax(moved ? [...before, ...after] : before);

  // the kernel, drawn as three bars in the middle row
  const KX = scaleLinear([0, 3], [W / 2 - 66, W / 2 + 66]);
  const KY = scaleLinear([0, 1], [K_BOTTOM, K_TOP + 12]);
  const names = ["stays put", "1 cell", "2 cells"];

  return (
    <VizFrame
      title="Move: shift, then blur"
      hint="Press Move a few times"
      readouts={
        <>
          <Readout label="moves" value={count} />
          <Readout label="tallest bar" value={pct(Math.max(...shown))} color={C.signal} big />
        </>
      }
      controls={
        <>
          <Slider
            label="Motion noise"
            value={noise}
            min={0}
            max={0.6}
            step={0.02}
            onChange={setNoise}
            format={(v) => `misses ${Math.round(v * 100)}% of moves`}
            color={C.grad}
          />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              onClick={() => {
                if (moved) setBefore(after);
                setMoved(true);
                setCount((c) => c + 1);
              }}
            >
              {moved ? "Move again" : "Move 1 cell"}
            </VizButton>
            <VizButton
              onClick={() => {
                setBefore(spike());
                setMoved(false);
                setCount(0);
              }}
            >
              Reset
            </VizButton>
          </div>
        </>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Belief before a move, the motion noise, and the belief after the move">
        <HatchDefs id={ids.hatch} />
        <BeliefBars b={before} top={ROWS.before[0]} bottom={ROWS.before[1]} yMax={yMax} title="Before" />

        <Label x={44 + 4} y={K_TOP - 6} anchor="start" size={12} color={C.gradInk} weight={600}>
          then blur: where it really ends up when told to move 1 cell
        </Label>
        <line x1={KX(0) - 10} x2={KX(3) + 10} y1={K_BOTTOM} y2={K_BOTTOM} stroke={C.lineStrong} />
        {k.map((p, j) => {
          const h = K_BOTTOM - KY(p);
          return (
            <g key={j}>
              <rect x={KX(j) + 8} y={K_BOTTOM - h} width={KX(1) - KX(0) - 16} height={h} rx={2} fill={C.grad} />
              <Label x={KX(j + 0.5)} y={K_BOTTOM - h - 5} size={12} color={C.gradInk} weight={600} mono>
                {`${Math.round(p * 100)}%`}
              </Label>
              <text x={KX(j + 0.5)} y={K_BOTTOM + 15} textAnchor="middle" fontSize={11} fill={C.ink3}>
                {names[j]}
              </text>
            </g>
          );
        })}

        <BeliefBars
          b={moved ? after : before.map(() => 0)}
          top={ROWS.after[0]}
          bottom={ROWS.after[1]}
          yMax={yMax}
          title={moved ? "= after: every bar shifted one cell and spread out" : "= after (press Move)"}
        />
        <CorridorStrip y={STRIP_Y} n={CELLS} doors={DOORS} hatchId={ids.hatch} loop />
      </svg>
    </VizFrame>
  );
}
