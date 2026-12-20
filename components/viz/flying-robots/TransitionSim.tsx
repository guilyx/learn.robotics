"use client";

import { useMemo, useRef, useState } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Legend,
  Readout,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { PLANE_WEIGHT, TRANS, simulateTransition, stallSpeed } from "./flight";

/**
 * A quadplane's transition. The pusher speeds it up while the lift rotors hold it in the air.
 * As the airspeed grows, the wing takes more of the weight. Turn the lift rotors off too early and
 * nobody is holding part of the weight: the craft sinks, and the wing may stall.
 */

const W = 560;
const H = 334;
const BAR = { x: 30, w: 46, y0: 280, y1: 64 };
const TX = scaleLinear([0, TRANS.tEnd], [240, W - 14]);
const VY = scaleLinear([0, 17], [124, 30]);
const HY = scaleLinear([0, 16], [272, 180]);
const VS = stallSpeed();

export function TransitionSim({ initialCut = 10 }: { initialCut?: number }) {
  const [cut, setCut] = useState(Number(initialCut));
  const [t, setT] = useState(0);
  const [running, setRunning] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();
  const run = useMemo(() => simulateTransition(cut), [cut]);
  const last = run.samples[run.samples.length - 1];
  const tMax = last.t;

  useAnimationFrame((dt) => {
    setT((x) => {
      if (x + dt >= tMax) {
        setRunning(false);
        return tMax;
      }
      return x + dt;
    });
  }, running && inView);

  const idx = Math.min(run.samples.length - 1, Math.round(t / TRANS.dt));
  const now = run.samples[idx];
  const done = t >= tMax - 1e-9;
  const shown = run.samples.slice(0, idx + 1).filter((_, i) => i % 4 === 0 || i === idx);

  const k = (BAR.y0 - BAR.y1) / PLANE_WEIGHT;
  const wingPx = now.wing * k;
  const rotorPx = now.rotors * k;
  const missing = Math.max(0, PLANE_WEIGHT - now.wing - now.rotors);
  const missPx = missing * k;
  const pct = (x: number) => `${Math.round((x / PLANE_WEIGHT) * 100)}%`;

  let result: { text: string; color: string };
  if (!done) result = { text: t === 0 ? "press Fly" : "flying…", color: C.ink3 };
  else if (run.crashedAt !== null) result = { text: `hit the ground at ${run.crashedAt.toFixed(1)} s`, color: C.b };
  else if (run.heightLost > 0.05) result = { text: `lost ${run.heightLost.toFixed(1)} m of height`, color: C.b };
  else result = { text: "smooth transition", color: C.good };

  const reset = () => {
    setT(0);
    setRunning(false);
  };

  return (
    <VizFrame
      title="A quadplane's transition"
      hint="Pick when the lift rotors stop, then fly"
      readouts={
        <>
          <Readout label="airspeed" value={`${now.v.toFixed(1)} m/s`} color={C.gradInk} />
          <Readout label="lift rotors" value={now.rotorsOn ? "on" : "off"} color={now.rotorsOn ? C.signal : C.ink3} />
          <Readout label="result" value={result.text} color={result.color} big />
        </>
      }
      controls={
        <>
          <Slider
            label="Turn the lift rotors off at"
            value={cut}
            min={4}
            max={12}
            step={0.5}
            onChange={(v) => {
              setCut(v);
              reset();
            }}
            format={(v) => `${v.toFixed(1)} m/s`}
          />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              disabled={running}
              onClick={() => {
                if (done) setT(0);
                setRunning(true);
              }}
            >
              Fly
            </VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "carried by the lift rotors" },
            { color: C.a, label: "carried by the wing" },
            { color: C.b, label: "carried by nobody: it sinks" },
            { color: C.grad, label: "airspeed", shape: "line" },
            { color: C.ink, label: "height", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A bar showing who carries the weight during a quadplane transition, with airspeed and height against time">
          <HatchDefs id={ids.hatch} color={C.b} />
          {/* weight bar */}
          <text x={BAR.x} y={30} fontSize={13} fontWeight={600} fill={C.ink}>
            The weight
          </text>
          <text x={BAR.x} y={48} fontSize={12} fill={C.ink3}>
            {PLANE_WEIGHT.toFixed(1)} N, held by…
          </text>
          <rect x={BAR.x} y={BAR.y1} width={BAR.w} height={BAR.y0 - BAR.y1} rx={4} fill={C.surface2} stroke={C.lineStrong} />
          <rect x={BAR.x} y={BAR.y0 - wingPx} width={BAR.w} height={wingPx} fill={mix(C.a, 0.75)} />
          <rect x={BAR.x} y={BAR.y0 - wingPx - rotorPx} width={BAR.w} height={rotorPx} fill={mix(C.signal, 0.75)} />
          {missPx > 1.5 && (
            <>
              <rect x={BAR.x} y={BAR.y1} width={BAR.w} height={missPx} fill={mix(C.b, 0.18)} />
              <rect x={BAR.x} y={BAR.y1} width={BAR.w} height={missPx} fill={`url(#${ids.hatch})`} stroke={C.b} strokeWidth={1.5} />
            </>
          )}
          {wingPx > 16 && (
            <Label x={BAR.x + BAR.w + 8} y={BAR.y0 - wingPx / 2 + 4} anchor="start" size={12} weight={600} color={C.a}>
              wing {pct(now.wing)}
            </Label>
          )}
          {rotorPx > 16 && (
            <Label x={BAR.x + BAR.w + 8} y={BAR.y0 - wingPx - rotorPx / 2 + 4} anchor="start" size={12} weight={600} color={C.signal}>
              rotors {pct(now.rotors)}
            </Label>
          )}
          {missPx > 16 && (
            <Label x={BAR.x + BAR.w + 8} y={BAR.y1 + missPx / 2 + 4} anchor="start" size={12} weight={600} color={C.b}>
              nobody {pct(missing)}
            </Label>
          )}
          {now.stalled && (
            <Label x={BAR.x + BAR.w / 2} y={BAR.y0 + 22} size={12} weight={700} color={C.b}>
              wing stalled
            </Label>
          )}

          {/* airspeed */}
          <Axes x={TX} y={VY} xTicks={[0, 2, 4, 6, 8, 10]} yTicks={[0, 5, 10, 15]} yLabel="m/s" />
          <line x1={TX(0)} x2={TX(TRANS.tEnd)} y1={VY(VS)} y2={VY(VS)} stroke={C.b} strokeDasharray="5 4" strokeWidth={1.5} />
          <Label x={TX(TRANS.tEnd) - 2} y={VY(VS) + 15} anchor="end" size={12} color={C.b}>
            stall speed {VS.toFixed(1)} m/s
          </Label>
          <Label x={TX(0) + 4} y={VY(17) + 2} anchor="start" size={12} weight={600} color={C.gradInk}>
            Airspeed
          </Label>
          <path d={shown.map((s, i) => `${i ? "L" : "M"}${TX(s.t).toFixed(1)} ${VY(s.v).toFixed(1)}`).join(" ")} fill="none" stroke={C.grad} strokeWidth={2.6} />

          {/* height */}
          <Axes x={TX} y={HY} xTicks={[0, 2, 4, 6, 8, 10]} yTicks={[0, 5, 10, 15]} xLabel="Time (s)" yLabel="m" />
          <Label x={TX(0) + 4} y={HY(16) - 4} anchor="start" size={12} weight={600} color={C.ink}>
            Height
          </Label>
          <path d={shown.map((s, i) => `${i ? "L" : "M"}${TX(s.t).toFixed(1)} ${HY(s.h).toFixed(1)}`).join(" ")} fill="none" stroke={C.ink} strokeWidth={2.4} />
          {t > 0 && <circle cx={TX(now.t)} cy={HY(now.h)} r={5} fill={run.crashedAt !== null && done ? C.b : C.ink} stroke={C.surface} strokeWidth={1.5} />}

          {/* when the rotors stopped */}
          {run.cutTime !== null && t >= run.cutTime && (
            <>
              <line x1={TX(run.cutTime)} x2={TX(run.cutTime)} y1={VY(17)} y2={HY(0)} stroke={C.signal} strokeDasharray="3 4" />
              <Label x={TX(run.cutTime) + 4} y={HY(3)} anchor="start" size={12} weight={600} color={C.signal}>
                rotors off
              </Label>
            </>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
