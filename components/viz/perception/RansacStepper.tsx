"use client";

import { useMemo, useState } from "react";
import { HatchDefs, Label, Legend, Obstacle, Readout, VizButton, VizFrame, scaleLinear, useSvgIds } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { FLOOR_BOXES, floorScene, inliersOf, leastSquares, lineY, ransacTries, type Line } from "./vision";

/**
 * RANSAC one try at a time. Each try picks two random points (orange rings), draws the line
 * through them and counts the points inside the band around it. The best try so far is kept.
 * At the end, refit on the best try's inliers; what's left over is clutter.
 */

const W = 560;
const PX = 108;
const X = scaleLinear([0.3, 4.95], [30, 30 + 4.65 * PX]);
const TOP = 26;
const Y = scaleLinear([-0.15, 0.85], [TOP + PX, TOP]);
const H = TOP + PX + 34;
const THRESH = 0.04;
const MAX_TRIES = 50;

const linePath = (l: Line) => {
  // clip the line to the plot box
  const x0 = 0.3;
  const x1 = 4.95;
  return { x1: X(x0), y1: Y(lineY(l, x0)), x2: X(x1), y2: Y(lineY(l, x1)) };
};

export function RansacStepper({ clutter = 0.4, n = 40, seed = 11 }: { clutter?: number; n?: number; seed?: number }) {
  const pts = useMemo(() => floorScene(Number(clutter), Number(n), Number(seed)), [clutter, n, seed]);
  const tries = useMemo(() => ransacTries(pts, MAX_TRIES, THRESH, 3), [pts]);
  const [k, setK] = useState(0); // tries done
  const [refit, setRefit] = useState(false);
  const ids = useSvgIds();

  const cur = k > 0 ? tries[k - 1] : null;
  let bestIdx = -1;
  for (let i = 0; i < k; i++) if (bestIdx < 0 || tries[i].count > tries[bestIdx].count) bestIdx = i;
  const best = bestIdx >= 0 ? tries[bestIdx] : null;
  const curIn = cur?.line ? inliersOf(pts, cur.line, THRESH) : null;
  const bestIn = best?.line ? inliersOf(pts, best.line, THRESH) : null;
  const finalLine = refit && bestIn ? leastSquares(pts.filter((_, i) => bestIn[i])) : null;
  const finalIn = finalLine ? inliersOf(pts, finalLine, THRESH) : null;

  const show = finalLine ?? cur?.line ?? null;
  const band = show
    ? `M${X(0.3)} ${Y(lineY(show, 0.3) + THRESH)} L${X(4.95)} ${Y(lineY(show, 4.95) + THRESH)} L${X(4.95)} ${Y(lineY(show, 4.95) - THRESH)} L${X(0.3)} ${Y(lineY(show, 0.3) - THRESH)} Z`
    : "";

  return (
    <VizFrame
      title="RANSAC, one try at a time"
      hint="Press Next try"
      readouts={
        <>
          <Readout label="tries" value={`${k}`} />
          <Readout label="this try" value={cur ? `${cur.count} points agree` : "–"} color={C.signal} />
          <Readout label="best so far" value={best ? `${best.count} points (try ${bestIdx + 1})` : "–"} color={C.signal} big />
          {finalIn && <Readout label="clutter found" value={`${finalIn.filter((v) => !v).length} points`} color={C.b} />}
        </>
      }
      controls={
        <div className="flex flex-wrap items-end gap-2">
          <VizButton
            variant="primary"
            disabled={k >= MAX_TRIES}
            onClick={() => {
              setRefit(false);
              setK((v) => Math.min(MAX_TRIES, v + 1));
            }}
          >
            Next try
          </VizButton>
          <VizButton
            disabled={k >= MAX_TRIES}
            onClick={() => {
              setRefit(false);
              setK((v) => Math.min(MAX_TRIES, v + 10));
            }}
          >
            10 more
          </VizButton>
          <VizButton disabled={!best} onClick={() => setRefit(true)}>
            Refit on the best inliers
          </VizButton>
          <VizButton
            onClick={() => {
              setK(0);
              setRefit(false);
            }}
          >
            Reset
          </VizButton>
        </div>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "the sample (two random points) and its line", shape: "line" },
            { color: C.a, label: "points inside the band agree" },
            { color: C.ink3, label: "best line so far", shape: "line" },
          ]}
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="RANSAC trying lines through pairs of points">
        <HatchDefs id={ids.hatch} />
        <defs>
          <clipPath id={`${ids.hatch}-clip`}>
            <rect x={X(0.3)} y={Y(0.85)} width={X(4.95) - X(0.3)} height={Y(-0.15) - Y(0.85)} />
          </clipPath>
        </defs>
        {FLOOR_BOXES.map((b) => (
          <Obstacle key={b.x0} hatchId={ids.hatch} x={X(b.x0)} y={Y(b.h)} width={X(b.x1) - X(b.x0)} height={Y(0) - Y(b.h)} stroke={C.ink3} />
        ))}
        <g clipPath={`url(#${ids.hatch}-clip)`}>
          {band && <path d={band} fill={mix(C.signal, 0.16)} />}
          {best?.line && !finalLine && best !== cur && (
            <line {...linePath(best.line)} stroke={C.ink3} strokeWidth={2} strokeDasharray="7 4" />
          )}
          {show && <line {...linePath(show)} stroke={C.signal} strokeWidth={finalLine ? 2.8 : 2} strokeDasharray={finalLine ? undefined : "8 4"} />}
        </g>
        {pts.map((p, i) => {
          const agree = finalIn ? finalIn[i] : curIn ? curIn[i] : true;
          const outlier = finalIn && !finalIn[i];
          return (
            <circle
              key={i}
              cx={X(p.x)}
              cy={Y(p.y)}
              r={4.2}
              fill={agree ? C.a : C.surface}
              stroke={outlier ? C.b : agree ? C.surface : C.ink3}
              strokeWidth={outlier ? 2 : 1.4}
            />
          );
        })}
        {cur && !finalLine &&
          [cur.i, cur.j].map((i) => <circle key={`s${i}`} cx={X(pts[i].x)} cy={Y(pts[i].y)} r={9} fill="none" stroke={C.signal} strokeWidth={2.4} />)}
        {finalLine && (
          <Label x={X(4.9)} y={Y(lineY(finalLine, 4.9)) - 12} anchor="end" color={C.signal} weight={600} size={12}>
            refit on the inliers
          </Label>
        )}
        {[1, 2, 3, 4].map((x) => (
          <text key={x} x={X(x)} y={H - 10} textAnchor="middle" fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
            {x} m
          </text>
        ))}
      </svg>
    </VizFrame>
  );
}
