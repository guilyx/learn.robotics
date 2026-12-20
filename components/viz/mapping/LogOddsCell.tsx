"use client";

import { useState } from "react";
import { Arrow, Axes, Label, Readout, Segmented, VizButton, VizFrame, scaleLinear, useReadableFontSize } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { L_FREE, L_MAX, L_MIN, L_OCC, inkShade, prob } from "./world";

/**
 * One cell's evidence, in log-odds. Each hit adds +0.85, each pass-through adds −0.41. The number
 * just adds up; the probability is the S-curve of that number. Optionally clamp it to [−2, 3.5].
 */

const W = 560;
const H = 272;
const LX = scaleLinear([-6, 6], [226, W - 16]);
const PY = scaleLinear([0, 1], [H - 60, 18]);
const CELL = { x: 14, y: 66, s: 112 };

const curve = Array.from({ length: 121 }, (_, i) => {
  const l = -6 + i * 0.1;
  return `${i ? "L" : "M"}${LX(l).toFixed(1)} ${PY(prob(l)).toFixed(1)}`;
}).join(" ");

const fmt = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;

export function LogOddsCell({ clampable = false }: { clampable?: boolean }) {
  const [events, setEvents] = useState<number[]>([]);
  const [clampOn, setClampOn] = useState<"off" | "on">("off");
  const useClamp = clampable && clampOn === "on";
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12);

  // replay the evidence, clamping as we go if asked
  let l = 0;
  const trail: number[] = [0];
  for (const e of events) {
    l += e;
    if (useClamp) l = Math.min(L_MAX, Math.max(L_MIN, l));
    trail.push(l);
  }
  const p = prob(l);
  const prev = trail.length > 1 ? trail[trail.length - 2] : null;
  const hits = events.filter((e) => e > 0).length;
  const passes = events.length - hits;
  const shown = Math.max(-6, Math.min(6, l));
  const off = l > 6 ? "right" : l < -6 ? "left" : null;
  const verdict = p >= 0.65 ? "occupied" : p <= 0.35 ? "free" : "unknown";
  const shade = inkShade(p);

  return (
    <VizFrame
      title="One cell, adding up evidence"
      hint="Add readings one at a time"
      readouts={
        <>
          <Readout label="hits" value={hits} color={C.a} />
          <Readout label="pass-throughs" value={passes} color={C.a} />
          <Readout label="log-odds ℓ" value={fmt(l).replace("+0.00", "0.00").replace("−0.00", "0.00")} color={C.signal} big />
          <Readout label="probability p" value={p.toFixed(3)} color={C.signal} big />
        </>
      }
      controls={
        <>
          <div className="flex flex-wrap items-end gap-2">
            <VizButton variant="primary" onClick={() => setEvents((e) => [...e, L_OCC])}>
              Beam ends here ({fmt(L_OCC)})
            </VizButton>
            <VizButton variant="primary" onClick={() => setEvents((e) => [...e, L_FREE])}>
              Beam passes through ({fmt(L_FREE)})
            </VizButton>
            <VizButton onClick={() => setEvents([])}>Reset</VizButton>
          </div>
          {clampable && (
            <Segmented
              label={`Clamp to [${L_MIN}, ${L_MAX}]`}
              options={[
                { value: "off", label: "Off" },
                { value: "on", label: "On" },
              ]}
              value={clampOn}
              onChange={setClampOn}
            />
          )}
        </>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A cell's log-odds and probability">
          <g ref={fsRef} />
        {/* the cell itself */}
        <rect x={CELL.x} y={CELL.y} width={CELL.s} height={CELL.s} fill={mix(C.ink, shade)} stroke={C.lineStrong} strokeWidth={1.5} rx={4} />
        <Label x={CELL.x + CELL.s / 2} y={CELL.y - 12} color={C.ink2} size={fs}>
          the cell
        </Label>
        <Label x={CELL.x + CELL.s / 2} y={CELL.y + CELL.s + 20} color={C.ink} weight={600} size={fs + 1}>
          {verdict}
        </Label>

        {/* S-curve: probability as a function of log-odds */}
        <Axes x={LX} y={PY} xTicks={[-6, -4, -2, 0, 2, 4, 6]} yTicks={[0, 0.5, 1]} xLabel="log-odds ℓ (adds up)" yLabel="probability p" />
        {useClamp && (
          <>
            <rect x={LX(-6)} y={PY(1)} width={LX(L_MIN) - LX(-6)} height={PY(0) - PY(1)} fill={mix(C.violet, 0.07)} />
            <rect x={LX(L_MAX)} y={PY(1)} width={LX(6) - LX(L_MAX)} height={PY(0) - PY(1)} fill={mix(C.violet, 0.07)} />
            <line x1={LX(L_MIN)} x2={LX(L_MIN)} y1={PY(0)} y2={PY(1)} stroke={C.violet} strokeDasharray="4 4" />
            <line x1={LX(L_MAX)} x2={LX(L_MAX)} y1={PY(0)} y2={PY(1)} stroke={C.violet} strokeDasharray="4 4" />
          </>
        )}
        <path d={curve} fill="none" stroke={C.ink2} strokeWidth={2} />
        {/* the last step, as a move along the log-odds axis */}
        {prev !== null && Math.abs(Math.max(-6, Math.min(6, prev)) - shown) > 0.05 && (
          <Arrow
            from={{ x: LX(Math.max(-6, Math.min(6, prev))), y: PY(0) - 12 }}
            to={{ x: LX(shown), y: PY(0) - 12 }}
            color={C.grad}
            width={2.4}
            head={8}
          />
        )}
        <line x1={LX(shown)} x2={LX(shown)} y1={PY(0)} y2={PY(p)} stroke={C.signal} strokeDasharray="3 3" />
        <line x1={LX(-6)} x2={LX(shown)} y1={PY(p)} y2={PY(p)} stroke={C.signal} strokeDasharray="3 3" />
        <circle cx={LX(shown)} cy={PY(p)} r={7} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        {off && (
          <Label x={LX(shown) + (off === "right" ? -10 : 10)} y={PY(p) + (off === "right" ? 24 : -14)} anchor={off === "right" ? "end" : "start"} color={C.signal} weight={600} size={fs}>
            {`ℓ = ${l.toFixed(1)}, off the chart`}
          </Label>
        )}
      </svg>
    </VizFrame>
  );
}
