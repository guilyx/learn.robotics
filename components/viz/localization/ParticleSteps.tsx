"use client";

import { useRef, useState } from "react";
import { Legend, Readout, Slider, VizButton, VizFrame, useAnimationFrame, useInView } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { createPF } from "./particles";
import { RH, RW, RoomView } from "./room";

/**
 * Monte Carlo localization one step at a time. Move every guess with the robot's odometry (plus
 * noise), weigh each guess by how well it explains the measured ranges (dot size = weight), then
 * resample: heavy guesses are copied, light ones disappear.
 */

const SEED = 5;
type Phase = "move" | "weigh" | "resample";

export function ParticleSteps({ n0 = 500 }: { n0?: number }) {
  const [n, setN] = useState(Number(n0));
  const [first] = useState(() => createPF(SEED, Number(n0)));
  const pf = useRef(first);
  const [, setVersion] = useState(0);
  const [auto, setAuto] = useState(false);
  const [last, setLast] = useState<Phase | null>(null);
  const acc = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);

  const s = pf.current.state;
  const next: Phase = s.weighed ? (s.resampled ? "move" : "resample") : s.resampled ? "move" : "weigh";
  const bump = () => setVersion((v) => v + 1);
  const act = (p: Phase) => {
    if (p === "move") pf.current.move();
    if (p === "weigh" && !s.weighed) pf.current.weigh();
    if (p === "resample" && s.weighed && !s.resampled) pf.current.resample();
    setLast(p);
    bump();
  };
  const reset = (count = n) => {
    pf.current = createPF(SEED, count);
    setAuto(false);
    setLast(null);
    bump();
  };

  useAnimationFrame((dt) => {
    acc.current += dt;
    if (acc.current < 0.65) return;
    acc.current = 0;
    act(next);
  }, auto && inView);

  const { spread, error } = pf.current.estimate();
  const neff = pf.current.effective();
  const caption: Record<Phase, string> = {
    move: "Every guess moved the way the wheels say the robot moved, plus a little noise.",
    weigh: "Bigger dots explain the measured ranges better. The dashed circles are the ranges.",
    resample: "Heavy guesses were copied, light ones dropped. Copies sit on top of each other until the next move.",
  };

  return (
    <VizFrame
      title="Move, weigh, resample"
      hint="Press the highlighted button"
      readouts={
        <>
          <Readout label="guesses" value={s.particles.length} />
          {last === "weigh" && <Readout label="guesses carrying the weight" value={neff.toFixed(0)} color={C.violet} />}
          <Readout label="cloud spread" value={`± ${spread.toFixed(2)} m`} color={C.signal} />
          <Readout label="estimate is off by" value={`${error.toFixed(2)} m${error < 0.3 ? " ✓" : ""}`} color={error < 0.3 ? C.good : C.ink} big />
        </>
      }
      controls={
        <>
          <div className="flex flex-wrap items-end gap-2">
            {(["move", "weigh", "resample"] as Phase[]).map((p) => (
              <VizButton
                key={p}
                variant={next === p && !auto ? "primary" : "ghost"}
                disabled={auto || (p === "weigh" && s.weighed) || (p === "resample" && (!s.weighed || s.resampled))}
                onClick={() => act(p)}
              >
                {p === "move" ? "1 · Move" : p === "weigh" ? "2 · Weigh" : "3 · Resample"}
              </VizButton>
            ))}
            <VizButton onClick={() => setAuto((a) => !a)}>{auto ? "Pause" : "Auto"}</VizButton>
            <VizButton onClick={() => reset()}>Reset</VizButton>
          </div>
          <Slider
            label="Number of guesses"
            value={n}
            min={50}
            max={2000}
            step={50}
            onChange={(v) => {
              setN(v);
              reset(v);
            }}
            format={(v) => `${v}`}
          />
        </>
      }
      caption={
        <div className="flex flex-col gap-2">
          {last && <p className="text-ink-2">{caption[last]}</p>}
          <Legend
            items={[
              { color: C.signal, label: "a guess (size = weight), and the estimate (ring)" },
              { color: C.a, label: "landmarks and measured ranges" },
              { color: C.ink, label: "the real robot" },
            ]}
          />
        </div>
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${RW} ${RH}`} className="w-full select-none" role="img" aria-label="A room with three landmarks, the real robot and a cloud of particles guessing its pose">
          <RoomView pf={pf.current} rings={s.weighed && !!s.z} showEstimate />
        </svg>
      </div>
    </VizFrame>
  );
}
