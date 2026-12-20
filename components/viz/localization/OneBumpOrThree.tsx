"use client";

import { useRef, useState } from "react";
import { HatchDefs, Label, Legend, Readout, VizFrame, clamp, scaleLinear, useSvgDrag, useSvgIds } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { CELLS } from "./corridor";
import { BeliefBars, CorridorStrip, CW, PAD_L, W, cellX } from "./parts";

/**
 * The robot has seen a door (with a sensor that never lies), so its belief is three equal spikes.
 * Squeeze that into one bell curve with the same mean and spread, and the curve's peak lands
 * between the doors. Drag the doors together and the bell curve becomes a fair summary.
 */

const H = 300;
const TOP = 30;
const BOTTOM = 176;
const STRIP_Y = 206;
const Y_MAX = 0.5;

/** Error function (Abramowitz & Stegun 7.1.26, |error| < 1.5e-7). */
function erf(x: number) {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

export function bellFit(doors: number[]) {
  const centres = doors.map((d) => d + 0.5);
  const mean = centres.reduce((a, c) => a + c, 0) / centres.length;
  const sd = Math.sqrt(centres.reduce((a, c) => a + (c - mean) ** 2, 0) / centres.length);
  const cdf = (x: number) => 0.5 * (1 + erf((x - mean) / (Math.SQRT2 * sd)));
  const onDoors = doors.reduce((a, d) => a + cdf(d + 1) - cdf(d), 0);
  const pdf = (x: number) => Math.exp(-0.5 * ((x - mean) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
  return { mean, sd, onDoors, pdf };
}

export function OneBumpOrThree({ doors0 = [3, 6, 13] }: { doors0?: number[] }) {
  const [doors, setDoors] = useState(doors0.map(Number));
  const [active, setActive] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();

  const dragTo = (k: number) => (p: { x: number }) => {
    setActive(k);
    const cell = clamp(Math.floor((p.x - PAD_L) / CW), 0, CELLS - 1);
    setDoors((ds) => (ds.some((d, j) => j !== k && d === cell) ? ds : ds.map((d, j) => (j === k ? cell : d))));
  };
  const end = () => setActive(null);
  const d0 = useSvgDrag(svg, dragTo(0), end);
  const d1 = useSvgDrag(svg, dragTo(1), end);
  const d2 = useSvgDrag(svg, dragTo(2), end);
  const drags = [d0, d1, d2];

  const b = Array.from({ length: CELLS }, (_, i) => (doors.includes(i) ? 1 / doors.length : 0));
  const fit = bellFit(doors);
  const Y = scaleLinear([0, Y_MAX], [BOTTOM, TOP]);
  const X = scaleLinear([0, CELLS], [cellX(0), cellX(CELLS)]);
  const pts: string[] = [];
  for (let i = 0; i <= 200; i++) {
    const x = (i / 200) * CELLS;
    pts.push(`${i ? "L" : "M"}${X(x).toFixed(1)} ${Y(Math.min(Y_MAX, fit.pdf(x))).toFixed(1)}`);
  }
  const area = `${pts.join(" ")} L${X(CELLS)} ${BOTTOM} L${X(0)} ${BOTTOM} Z`;
  const peakCell = Math.floor(fit.mean);
  const peakAtDoor = doors.includes(peakCell);

  return (
    <VizFrame
      title="Three spikes or one bump?"
      hint="Drag the doors along the corridor"
      readouts={
        <>
          <Readout
            label="bell curve's best guess"
            value={`${fit.mean.toFixed(1)} m · ${peakAtDoor ? "a door ✓" : "a wall ✗"}`}
            color={peakAtDoor ? C.good : C.b}
            big
          />
          <Readout label="bell curve's chance on the doors" value={`${(fit.onDoors * 100).toFixed(0)}%`} color={C.violet} />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "the belief: a third on each door" },
            { color: C.violet, label: "one bell curve with the same mean and spread", shape: "line" },
            { color: C.a, label: "a door (drag me)" },
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Three belief spikes at the doors compared with a single bell curve">
        <HatchDefs id={ids.hatch} />
        <path d={area} fill={mix(C.violet, 0.12)} />
        <BeliefBars b={b} top={TOP} bottom={BOTTOM} yMax={Y_MAX} />
        <path d={pts.join(" ")} fill="none" stroke={C.violet} strokeWidth={2.4} />
        <line x1={X(fit.mean)} x2={X(fit.mean)} y1={TOP + 4} y2={STRIP_Y + 46} stroke={C.violet} strokeWidth={1.5} strokeDasharray="4 4" />
        <Label x={X(fit.mean)} y={TOP - 4} color={C.violet} weight={600} size={12}>
          bell curve&apos;s peak
        </Label>
        <CorridorStrip
          y={STRIP_Y}
          n={CELLS}
          doors={doors}
          hatchId={ids.hatch}
          doorHandlers={(k) => drags[k].handlers}
          activeDoor={active}
        />
      </svg>
    </VizFrame>
  );
}
