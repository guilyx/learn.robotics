"use client";

import { useMemo, useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Legend,
  Readout,
  RobotGlyph,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  useAnimationFrame,
  useInView,
  useReadableFontSize,
  useSvgIds,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { CELLS, DOORS, argmax, corridorRun, kernel, move, sense, uniform, type Reading } from "./corridor";
import { BeliefBars, CorridorStrip, W, cellMid, niceMax, pct } from "./parts";

/**
 * The whole histogram filter on the loop corridor. Sense multiplies the belief by the sensor
 * model; Move shifts and blurs it. Auto alternates the two. The robot's random draws are seeded,
 * so everyone sees the same run.
 */

const H = 326;
const TOP = 30;
const BOTTOM = 180;
const STRIP_Y = 216;
const SEED = 18;
const START = 0;
const STRIP_FLOOR = STRIP_Y + 12 + 17;

type State = { b: number[]; cell: number; moves: number; reads: number; last: Reading | null; next: "sense" | "move" };
const fresh = (): State => ({ b: uniform(), cell: START, moves: 0, reads: 0, last: null, next: "sense" });

export function BayesCorridor({ accuracy = 0.9, noise0 = 0.1 }: { accuracy?: number; noise0?: number }) {
  const run = useMemo(() => corridorRun(SEED, START), []);
  const [s, setS] = useState<State>(fresh);
  const [pHit, setPHit] = useState(Number(accuracy));
  const [noise, setNoise] = useState(Number(noise0));
  const [show, setShow] = useState(true);
  const [auto, setAuto] = useState(false);
  const acc = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();
  const [labelRef, fs] = useReadableFontSize<SVGGElement>(12);

  const doSense = () =>
    setS((st) => {
      const z = run.reading(st.reads, st.cell, pHit);
      return { ...st, b: sense(st.b, z, pHit), reads: st.reads + 1, last: z, next: "move" };
    });
  const doMove = () =>
    setS((st) => {
      const cell = (st.cell + run.actualStep(st.moves, noise)) % CELLS;
      return { ...st, b: move(st.b, 1, kernel(noise)), cell, moves: st.moves + 1, last: null, next: "sense" };
    });

  useAnimationFrame((dt) => {
    acc.current += dt;
    if (acc.current < 0.75) return;
    acc.current = 0;
    if (s.next === "sense") doSense();
    else doMove();
  }, auto && inView);

  const best = argmax(s.b);
  const yMax = niceMax(s.b);
  const confident = s.b[best] >= 0.25;

  return (
    <VizFrame
      title="Move and sense, over and over"
      hint="Press Sense and Move, or Auto"
      readouts={
        <>
          <Readout label="moves" value={s.moves} />
          <Readout label="last reading" value={s.last === null ? "–" : s.last ? "door" : "wall"} color={C.a} />
          <Readout label="best guess" value={`${best}–${best + 1} m · ${pct(s.b[best])}`} color={C.signal} big />
          {show && <Readout label="on the real cell" value={pct(s.b[s.cell])} color={C.ink} />}
        </>
      }
      controls={
        <>
          <div className="flex flex-wrap items-end gap-2">
            <VizButton variant={s.next === "sense" ? "primary" : "ghost"} onClick={doSense} disabled={auto}>
              Sense
            </VizButton>
            <VizButton variant={s.next === "move" ? "primary" : "ghost"} onClick={doMove} disabled={auto}>
              Move
            </VizButton>
            <VizButton onClick={() => setAuto((a) => !a)}>{auto ? "Pause" : "Auto"}</VizButton>
            <VizButton
              onClick={() => {
                setAuto(false);
                setS(fresh());
              }}
            >
              Reset
            </VizButton>
          </div>
          <Segmented
            label="The real robot"
            options={[
              { value: 1, label: "Shown" },
              { value: 0, label: "Hidden" },
            ]}
            value={show ? 1 : 0}
            onChange={(v) => setShow(v === 1)}
          />
          <Slider
            label="Sensor is right"
            value={pHit}
            min={0.6}
            max={0.99}
            step={0.01}
            onChange={setPHit}
            format={(v) => `${Math.round(v * 100)}% of the time`}
            color={C.a}
          />
          <Slider
            label="Motion noise"
            value={noise}
            min={0}
            max={0.5}
            step={0.02}
            onChange={setNoise}
            format={(v) => `misses ${Math.round(v * 100)}% of moves`}
            color={C.grad}
          />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "belief, and the best guess (ring)" },
            { color: C.a, label: "doors and readings" },
            { color: C.ink, label: "the real robot" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot in a loop corridor and its belief, updated by sensing and moving">
          <HatchDefs id={ids.hatch} />
          <BeliefBars b={s.b} top={TOP} bottom={BOTTOM} yMax={yMax} />
          <CorridorStrip y={STRIP_Y} n={CELLS} doors={DOORS} hatchId={ids.hatch} loop />
          {confident && <RobotGlyph x={cellMid(best)} y={STRIP_FLOOR} theta={0} r={8} variant="estimate" />}
          {show && <RobotGlyph x={cellMid(s.cell)} y={STRIP_FLOOR} theta={0} r={8} />}
          <g ref={labelRef} />
          {show && s.last !== null && (
            <>
              <line x1={cellMid(s.cell)} x2={cellMid(s.cell)} y1={STRIP_FLOOR - 10} y2={STRIP_Y + 13} stroke={C.a} strokeWidth={2} strokeDasharray="2 3" />
              <Label x={cellMid(s.cell)} y={STRIP_Y - 8} color={C.a} weight={600} size={fs}>
                {s.last ? "door!" : "wall"}
              </Label>
            </>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
