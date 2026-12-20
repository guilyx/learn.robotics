"use client";

import { useState } from "react";
import { HatchDefs, Legend, Readout, Segmented, VizButton, VizFrame, useSvgIds } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { CELLS, DOORS, uniform } from "./corridor";
import { BeliefBars, CorridorStrip, CW, W, cellX, niceMax, pct } from "./parts";

/**
 * A robot somewhere in a corridor with three doors. Its belief is one probability per cell,
 * drawn as bars. Switch between "lost" and "just saw a door", or place your own bets with chips,
 * then show where the robot really is.
 */

const H = 300;
const BARS_TOP = 30;
const BARS_BOTTOM = 176;
const STRIP_Y = 206;
const TRUE_CELL = 6;
const CHIPS = 12;

type Mode = "lost" | "door" | "bets";

export function CorridorBelief({ start = "lost" }: { start?: Mode }) {
  const [mode, setMode] = useState<Mode>(start);
  const [show, setShow] = useState(false);
  const [chips, setChips] = useState<number[]>([]);
  const ids = useSvgIds();

  const doorBelief = Array.from({ length: CELLS }, (_, i) => (DOORS.includes(i) ? 1 / DOORS.length : 0));
  const counts = Array.from({ length: CELLS }, (_, i) => chips.filter((c) => c === i).length);
  const b = mode === "lost" ? uniform() : mode === "door" ? doorBelief : chips.length ? counts.map((c) => c / chips.length) : counts;
  const total = b.reduce((a, v) => a + v, 0);
  const yMax = mode === "bets" ? niceMax(b, [0.25, 0.5, 1]) : niceMax(b);
  const left = CHIPS - chips.length;

  const place = (i: number) => {
    if (mode !== "bets" || left <= 0) return;
    setChips((c) => [...c, i]);
  };

  return (
    <VizFrame
      title="Where is the robot?"
      hint={mode === "bets" ? "Tap a cell to put a chip on it" : "Switch beliefs · show the robot"}
      readouts={
        <>
          {mode === "lost" && <Readout label="each cell" value={pct(1 / CELLS)} color={C.signal} />}
          {mode === "door" && <Readout label="each door" value={pct(1 / DOORS.length)} color={C.signal} />}
          {mode === "bets" && <Readout label="chips left" value={`${left} of ${CHIPS}`} color={left ? C.signal : C.ink3} />}
          <Readout label="all bars add up to" value={total > 0 ? pct(total) : "nothing yet"} />
          {show && (
            <Readout
              label="on the robot's real cell"
              value={total > 0 ? pct(b[TRUE_CELL]) : "–"}
              color={total > 0 && b[TRUE_CELL] === 0 ? C.b : C.ink}
              big
            />
          )}
        </>
      }
      controls={
        <>
          <Segmented
            label="The robot's belief"
            options={[
              { value: "lost", label: "Lost" },
              { value: "door", label: "Sees a door" },
              { value: "bets", label: "Your bets" },
            ]}
            value={mode}
            onChange={setMode}
          />
          <Segmented
            label="The real robot"
            options={[
              { value: 0, label: "Hidden" },
              { value: 1, label: "Shown" },
            ]}
            value={show ? 1 : 0}
            onChange={(v) => setShow(v === 1)}
          />
          {mode === "bets" && (
            <div className="flex items-end gap-2">
              <VizButton onClick={() => setChips((c) => c.slice(0, -1))} disabled={!chips.length}>
                Undo
              </VizButton>
              <VizButton onClick={() => setChips([])} disabled={!chips.length}>
                Clear
              </VizButton>
            </div>
          )}
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "the robot's belief: one probability per cell" },
            { color: C.a, label: "a door" },
            { color: C.ink, label: "the real robot" },
          ]}
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A corridor with three doors and a bar chart of the robot's belief over its cells">
        <HatchDefs id={ids.hatch} />
        <BeliefBars b={b} top={BARS_TOP} bottom={BARS_BOTTOM} yMax={yMax} valueLabels={mode === "bets"} />
        {mode === "bets" && chips.length === 0 && (
          <text x={W / 2 + 20} y={(BARS_TOP + BARS_BOTTOM) / 2} textAnchor="middle" fontSize={14} fill={C.ink3}>
            Tap a cell to place your first chip
          </text>
        )}
        <CorridorStrip y={STRIP_Y} n={CELLS} doors={DOORS} hatchId={ids.hatch} robotCell={show ? TRUE_CELL : null} />
        {/* tap targets: a whole column per cell */}
        {mode === "bets" &&
          Array.from({ length: CELLS }, (_, i) => (
            <rect
              key={i}
              x={cellX(i)}
              y={BARS_TOP - 10}
              width={CW}
              height={STRIP_Y + 54 - BARS_TOP}
              fill="transparent"
              style={{ cursor: left > 0 ? "pointer" : "default" }}
              onClick={() => place(i)}
            />
          ))}
      </svg>
    </VizFrame>
  );
}
