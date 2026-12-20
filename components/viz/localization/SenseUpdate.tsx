"use client";

import { useState } from "react";
import { HatchDefs, Readout, Segmented, Slider, VizButton, VizFrame, useSvgIds } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { CELLS, DOORS, likelihood, sense, uniform, type Reading } from "./corridor";
import { BeliefBars, CorridorStrip, W, niceMax, pct } from "./parts";

/**
 * The measurement update, one multiplication at a time: the belief before, times how likely the
 * reading is in each cell, then normalised so it adds up to 1 again. Sense repeatedly to chain updates.
 */

const H = 414;
const ROWS = { before: [36, 104], lik: [140, 200], after: [236, 304] } as const;
const STRIP_Y = 334;

export function SenseUpdate({ accuracy = 0.9 }: { accuracy?: number }) {
  const [before, setBefore] = useState<number[]>(uniform());
  const [sensed, setSensed] = useState(false);
  const [reading, setReading] = useState<Reading>(1);
  const [pHit, setPHit] = useState(Number(accuracy));
  const [count, setCount] = useState(0);
  const ids = useSvgIds();

  const lik = likelihood(reading, pHit);
  const after = sense(before, reading, pHit);
  const products = before.reduce((a, p, i) => a + p * lik[i], 0);
  const yMax = niceMax(sensed ? [...before, ...after] : before);
  const atDoor = (b: number[]) => DOORS.reduce((a, d) => a + b[d], 0);

  const doSense = () => {
    if (sensed) setBefore(after);
    setSensed(true);
    setCount((c) => c + 1);
  };
  const reset = () => {
    setBefore(uniform());
    setSensed(false);
    setCount(0);
  };

  return (
    <VizFrame
      title="Sense: multiply, then normalise"
      hint="Pick a reading, then press Sense"
      readouts={
        sensed ? (
          <>
            <Readout label="readings so far" value={count} />
            <Readout label="products add up to" value={products.toFixed(3)} color={C.ink2} />
            <Readout label="chance it's at a door" value={pct(atDoor(after))} color={C.signal} big />
          </>
        ) : (
          <>
            <Readout label="chance it's at a door" value={pct(atDoor(before))} color={C.signal} />
            <Readout label="after sensing" value="press Sense" color={C.ink3} />
          </>
        )
      }
      controls={
        <>
          <Segmented
            label="The sensor reads"
            options={[
              { value: 1, label: "Door" },
              { value: 0, label: "Wall" },
            ]}
            value={reading}
            onChange={(v) => setReading(v as Reading)}
          />
          <Slider
            label="Sensor is right"
            value={pHit}
            min={0.5}
            max={0.99}
            step={0.01}
            onChange={setPHit}
            format={(v) => `${Math.round(v * 100)}% of the time`}
            color={C.a}
          />
          <div className="flex items-end gap-2">
            <VizButton variant="primary" onClick={doSense}>
              {sensed ? "Sense again" : "Sense"}
            </VizButton>
            <VizButton onClick={reset}>Reset to lost</VizButton>
          </div>
        </>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Belief before sensing, the likelihood of the reading in each cell, and the belief after">
        <HatchDefs id={ids.hatch} />
        <BeliefBars b={before} top={ROWS.before[0]} bottom={ROWS.before[1]} yMax={yMax} title="Before" />
        <BeliefBars
          b={lik}
          top={ROWS.lik[0]}
          bottom={ROWS.lik[1]}
          yMax={1}
          color={C.a}
          titleColor={C.a}
          title={`× how likely "${reading ? "door" : "wall"}" is in each cell`}
          tickFormat={(v) => (v === 0 ? "0" : v.toFixed(1))}
        />
        <BeliefBars
          b={sensed ? after : before.map(() => 0)}
          top={ROWS.after[0]}
          bottom={ROWS.after[1]}
          yMax={yMax}
          title={sensed ? `= after, divided by ${products.toFixed(3)} so it adds up to 1` : "= after (press Sense)"}
        />
        <CorridorStrip y={STRIP_Y} n={CELLS} doors={DOORS} hatchId={ids.hatch} />
      </svg>
    </VizFrame>
  );
}
