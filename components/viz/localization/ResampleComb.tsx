"use client";

import { useRef, useState } from "react";
import { Label, Readout, Segmented, VizButton, VizFrame, clamp, scaleLinear, useSvgDrag } from "@/components/viz/kit";
import { rng } from "@/lib/data";
import { C, mix } from "@/lib/palette";

/**
 * Resampling eight guesses. Their weights are laid end to end along a line from 0 to 1. Low-variance
 * resampling drops a comb of eight evenly spaced pointers with one random offset; independent
 * resampling drops eight pointers at random. Each pointer copies the guess it lands on.
 */

const W = 560;
const H = 252;
const WEIGHTS = [0.28, 0.05, 0.05, 0.17, 0.12, 0.05, 0.22, 0.06];
const N = WEIGHTS.length;
const X = scaleLinear([0, 1], [40, W - 40]);
const BAR_Y = 104;
const BAR_H = 34;
const CUM = WEIGHTS.reduce<number[]>((a, w) => [...a, (a[a.length - 1] ?? 0) + w], []);

function pick(u: number) {
  const i = CUM.findIndex((c) => u < c);
  return i === -1 ? N - 1 : i;
}

type Mode = "comb" | "random";

export function ResampleComb() {
  const [mode, setMode] = useState<Mode>("comb");
  const [offset, setOffset] = useState(0.06);
  const [draw, setDraw] = useState(0);
  const [seen, setSeen] = useState<{ lo: number[]; hi: number[]; draws: number }>({ lo: [], hi: [], draws: 0 });
  const r = useRef(rng(21));
  const [randoms, setRandoms] = useState<number[]>(() => {
    const g = rng(7);
    return Array.from({ length: N }, () => g());
  });
  const svg = useRef<SVGSVGElement>(null);

  const pointers = mode === "comb" ? Array.from({ length: N }, (_, m) => offset + m / N) : randoms;
  const counts = WEIGHTS.map((_, i) => pointers.filter((u) => pick(u) === i).length);

  const record = (c: number[]) =>
    setSeen((s) => ({
      lo: c.map((v, i) => Math.min(v, s.lo[i] ?? v)),
      hi: c.map((v, i) => Math.max(v, s.hi[i] ?? v)),
      draws: s.draws + 1,
    }));

  const drawAgain = () => {
    let next: number[];
    if (mode === "comb") {
      const o = r.current() / N;
      setOffset(o);
      next = Array.from({ length: N }, (_, m) => o + m / N);
    } else {
      next = Array.from({ length: N }, () => r.current());
      setRandoms(next);
    }
    setDraw((d) => d + 1);
    record(WEIGHTS.map((_, i) => next.filter((u) => pick(u) === i).length));
  };

  const drag = useSvgDrag(svg, (p) => {
    if (mode !== "comb") return;
    setOffset(clamp(X.invert(p.x), 0, 1 / N - 1e-6));
  });

  return (
    <VizFrame
      title="Eight pointers, eight copies"
      hint={mode === "comb" ? "Drag the first pointer, or draw again" : "Draw again a few times"}
      readouts={
        <>
          <Readout label="draws" value={draw} />
          <Readout label="guess 1 (28%) copied" value={`${counts[0]} times`} color={C.signal} big />
          {seen.draws > 0 && (
            <Readout label="seen so far" value={`${seen.lo[0]} to ${seen.hi[0]} times`} color={C.ink2} />
          )}
        </>
      }
      controls={
        <>
          <Segmented
            label="How to place the pointers"
            options={[
              { value: "comb", label: "Low-variance" },
              { value: "random", label: "Independent" },
            ]}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setSeen({ lo: [], hi: [], draws: 0 });
              setDraw(0);
            }}
          />
          <div className="flex items-end gap-2">
            <VizButton variant="primary" onClick={drawAgain}>
              Draw again
            </VizButton>
          </div>
        </>
      }
      caption="Each guess owns a stretch of the line as long as its weight. A pointer that lands in a stretch makes one copy of that guess."
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Weights laid end to end with resampling pointers above them">
        {/* the cumulative weight line */}
        {WEIGHTS.map((w, i) => {
          const x0 = X(CUM[i] - w);
          const x1 = X(CUM[i]);
          return (
            <g key={i}>
              <rect x={x0} y={BAR_Y} width={x1 - x0} height={BAR_H} fill={mix(C.signal, i % 2 ? 0.35 : 0.6)} stroke={C.surface} strokeWidth={1.5} />
              <text x={(x0 + x1) / 2} y={BAR_Y + BAR_H / 2 + 5} textAnchor="middle" fontSize={13} fontWeight={600} fill={C.ink}>
                {i + 1}
              </text>
              <text x={(x0 + x1) / 2} y={BAR_Y + BAR_H + 17} textAnchor="middle" fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
                {Math.round(w * 100)}%
              </text>
              <text
                x={(x0 + x1) / 2}
                y={BAR_Y + BAR_H + 42}
                textAnchor="middle"
                fontSize={14}
                fontWeight={700}
                fill={counts[i] ? C.signal : C.ink3}
                fontFamily="var(--font-geist-mono), monospace"
              >
                ×{counts[i]}
              </text>
            </g>
          );
        })}
        <text x={X(0)} y={BAR_Y + BAR_H + 17} textAnchor="middle" fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
          0
        </text>
        <Label x={X(0) - 4} y={BAR_Y + BAR_H + 66} anchor="start" size={12} color={C.ink3}>
          weight of each guess (above) · copies it gets (×)
        </Label>

        {/* the comb spacing */}
        {mode === "comb" && (
          <>
            <path d={`M${X(offset + 2 / N)} 38 v-5 H${X(offset + 3 / N)} v5`} fill="none" stroke={C.ink3} />
            <Label x={X(offset + 2.5 / N)} y={27} size={12} color={C.ink3}>
              1/8 apart
            </Label>
          </>
        )}

        {/* pointers */}
        {pointers.map((u, m) => {
          const x = X(u);
          const isFirst = mode === "comb" && m === 0;
          return (
            <g key={m}>
              <line x1={x} x2={x} y1={48} y2={BAR_Y - 6} stroke={C.ink} strokeWidth={1.8} />
              <path d={`M${x} ${BAR_Y - 1} l-5 -8 h10 Z`} fill={C.ink} />
              {isFirst ? (
                <g {...drag.handlers}>
                  <circle cx={x} cy={48} r={16} fill="transparent" />
                  <circle cx={x} cy={48} r={drag.dragging ? 8 : 6.5} fill={C.violet} stroke={C.surface} strokeWidth={2} />
                </g>
              ) : (
                <circle cx={x} cy={48} r={3.5} fill={C.ink} />
              )}
            </g>
          );
        })}
        {mode === "comb" && (
          <Label x={X(offset) - 8} y={27} anchor="start" size={12} color={C.violet} weight={600}>
            random start
          </Label>
        )}
      </svg>
    </VizFrame>
  );
}
