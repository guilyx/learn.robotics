"use client";

import { useRef, useState } from "react";
import {
  Legend,
  Readout,
  Segmented,
  VizButton,
  VizFrame,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { createPF, type PF } from "./particles";
import { RH, RW, RoomView } from "./room";

/**
 * The kidnapped robot. The filter runs on its own (move, weigh, resample, about three times a
 * second). Kidnap the robot to the far side of its loop and see whether the cloud can find it again,
 * with and without a few random guesses sprinkled in at every resample.
 */

const SEED = 9;
const N = 500;
const TICK = 0.35;
const GOOD = 0.3;

type Track = { since: number | null; goodRun: number; recovered: number | null };

export function KidnapRecovery({ inject0 = 0 }: { inject0?: number }) {
  const [inject, setInject] = useState(Number(inject0));
  const [first] = useState(() => {
    const pf = createPF(SEED, N);
    pf.state.inject = Number(inject0);
    return pf;
  });
  const pf = useRef<PF>(first);
  const [, setVersion] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [track, setTrack] = useState<Track>({ since: null, goodRun: 0, recovered: null });
  const acc = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();

  const tick = () => {
    const f = pf.current;
    if (f.state.weighed && !f.state.resampled) f.resample();
    f.move();
    f.weigh();
    const err = f.estimate().error;
    setTrack((t) => {
      if (t.since === null) return t;
      const since = t.since + 1;
      const goodRun = err < GOOD ? t.goodRun + 1 : 0;
      const recovered = t.recovered ?? (goodRun >= 3 ? since - 2 : null);
      return { since, goodRun, recovered };
    });
    setVersion((v) => v + 1);
  };

  useAnimationFrame((dt) => {
    acc.current += dt;
    if (acc.current < TICK) return;
    acc.current = 0;
    tick();
  }, playing && !reduced && inView);

  const { error } = pf.current.estimate();
  const lost = error >= GOOD;

  return (
    <VizFrame
      title="The kidnapped robot"
      hint="Kidnap it, with and without random guesses"
      readouts={
        <>
          <Readout label="estimate is off by" value={`${error.toFixed(2)} m ${lost ? "✗" : "✓"}`} color={lost ? C.b : C.good} big />
          {track.since !== null && (
            <Readout
              label={track.recovered !== null ? "found it again after" : "moves since the kidnap"}
              value={track.recovered !== null ? `${track.recovered} moves` : track.since}
              color={track.recovered !== null ? C.good : C.ink}
            />
          )}
        </>
      }
      controls={
        <>
          <Segmented
            label="Random guesses at each resample"
            options={[
              { value: 0, label: "None" },
              { value: 0.1, label: "1 in 10" },
            ]}
            value={inject}
            onChange={(v) => {
              setInject(v);
              pf.current.state.inject = v;
            }}
          />
          <div className="flex flex-wrap items-end gap-2">
            <VizButton
              variant="primary"
              onClick={() => {
                pf.current.kidnap();
                setTrack({ since: 0, goodRun: 0, recovered: null });
                setVersion((v) => v + 1);
              }}
            >
              Kidnap the robot
            </VizButton>
            {reduced ? (
              <VizButton onClick={tick}>Step</VizButton>
            ) : (
              <VizButton onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</VizButton>
            )}
            <VizButton
              onClick={() => {
                const f = createPF(SEED, N);
                f.state.inject = inject;
                pf.current = f;
                setTrack({ since: null, goodRun: 0, recovered: null });
                setVersion((v) => v + 1);
              }}
            >
              Reset
            </VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "guesses and the estimate (ring)" },
            { color: C.a, label: "landmarks and range beams" },
            { color: C.ink, label: "the real robot" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${RW} ${RH}`} className="w-full select-none" role="img" aria-label="A particle filter tracking a robot that can be kidnapped to another place">
          <RoomView pf={pf.current} beams showEstimate />
        </svg>
      </div>
    </VizFrame>
  );
}
