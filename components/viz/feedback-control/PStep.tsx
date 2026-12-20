"use client";

import { useMemo, useState } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Legend,
  Readout,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useSvgIds,
  useReadableFontSize,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { CART, simulatePid, tracePath } from "./cart";
import {
  Cart,
  ClipRect,
  PushArrow,
  Ramp,
  TargetMark,
  sampleAt,
  usePlayback,
  type RampGeometry,
} from "./parts";

/**
 * Proportional control of the cart: push = Kp × error. The target jumps from 0 to 1 m and the
 * cart follows. On the ramp it stops short, by exactly the slope's pull divided by Kp.
 */

const W = 560;
const H = 424;
const T = 8;
const TARGET = 1;
const PT = { x0: 66, x1: 540, y0: 370, y1: 196 };
const X = scaleLinear([0, T], [PT.x0, PT.x1]);
const Y = scaleLinear([0, 1.6], [PT.y0, PT.y1]);

function geometry(ramp: boolean): RampGeometry {
  return {
    ox: 40,
    oy: ramp ? 140 : 116,
    s0: -0.12,
    s1: 1.55,
    k: 300,
    deg: ramp ? CART.rampDeg : 0,
  };
}

export function PStep({
  initialKp = 10,
  initialGround = "ramp",
  showGround = true,
}: {
  initialKp?: number;
  initialGround?: "flat" | "ramp";
  showGround?: boolean;
}) {
  const [kp, setKp] = useState(Number(initialKp));
  const [ground, setGround] = useState<"flat" | "ramp">(initialGround);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 16);
  const clip = `${ids.hatch}-clip`;
  const slope = ground === "ramp" ? CART.slope : 0;
  const g = geometry(ground === "ramp");

  const sim = useMemo(
    () => simulatePid({ kp, slope, T, target: TARGET }),
    [kp, slope],
  );
  // a long run tells us where it really ends up, and whether it ever settles
  const long = useMemo(() => {
    const r = simulatePid({ kp, slope, T: 30, target: TARGET });
    const tail = r.x.slice(2500);
    const lo = Math.min(...tail);
    const hi = Math.max(...tail);
    return {
      settled: hi - lo < 0.01,
      final: tail.reduce((a, b) => a + b, 0) / tail.length,
    };
  }, [kp, slope]);

  const play = usePlayback(T, `${kp}|${slope}`);
  const k = sampleAt(play.t, CART.dt, sim.x.length);
  const x = sim.x[k];
  const F = sim.F[k];
  const gap = TARGET - long.final;

  return (
    <VizFrame
      title="Push in proportion to the error"
      hint="Change Kp"
      readouts={
        <>
          <Readout label="motor" value={`${F.toFixed(1)} N`} color={C.signal} />
          <Readout
            label="ends up at"
            value={
              long.settled ? `${long.final.toFixed(2)} m` : "never settles"
            }
            color={long.settled ? C.ink : C.b}
          />
          {long.settled && (
            <Readout
              label="gap"
              value={`${(gap * 100).toFixed(1)} cm`}
              color={Math.abs(gap) < 0.005 ? C.good : C.b}
              big
            />
          )}
        </>
      }
      controls={
        <>
          <Slider
            label="Gain Kp (newtons per metre of error)"
            value={kp}
            min={2}
            max={100}
            step={1}
            onChange={setKp}
            format={(v) => `${v.toFixed(0)} N/m`}
          />
          {showGround && (
            <Segmented
              label="Ground"
              options={[
                { value: "flat", label: "Flat" },
                { value: "ramp", label: "Ramp" },
              ]}
              value={ground}
              onChange={setGround}
            />
          )}
          <div className="flex items-end gap-2">
            <VizButton onClick={play.toggle}>
              {play.playing ? "Pause" : play.done ? "Replay" : "Play"}
            </VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.ink, label: "cart position", shape: "line" },
            { color: C.a, label: "target", shape: "line" },
            { color: C.signal, label: "motor push" },
            ...(slope && long.settled
              ? [{ color: C.b, label: "the gap that's left" }]
              : []),
          ]}
        />
      }
    >
      <div ref={play.ref}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full select-none"
          role="img"
          aria-label="A cart moving to a target under proportional control, with its position plotted over time"
        >
          <g ref={fsRef} />
          <HatchDefs id={ids.hatch} />
          <ClipRect id={clip} x0={PT.x0} x1={PT.x1} y0={PT.y0} y1={PT.y1 - 6} />

          <Ramp g={g} hatchId={ids.hatch} ticks={false} />
          <TargetMark g={g} s={TARGET} height={84} size={fs} />
          <Cart g={g} s={x} />
          <PushArrow
            g={g}
            s={x}
            force={F}
            pxPerN={3}
            lift={42}
            label={`${Math.abs(F).toFixed(1)} N`}
            size={fs}
          />
          {slope > 0 && (
            <Label x={52} y={176} anchor="start" color={C.ink3} size={fs}>
              the ramp pulls the cart back with 2 N
            </Label>
          )}

          <Axes
            x={X}
            y={Y}
            xTicks={[0, 2, 4, 6, 8]}
            yTicks={[0, 0.5, 1, 1.5]}
            xLabel="Time (s)"
            yLabel="Position (m)"
          />
          <g clipPath={`url(#${clip})`}>
            <line
              x1={PT.x0}
              x2={PT.x1}
              y1={Y(TARGET)}
              y2={Y(TARGET)}
              stroke={C.a}
              strokeWidth={1.6}
              strokeDasharray="5 4"
            />
            <path
              d={tracePath(sim.t, sim.x, X, Y, 2)}
              fill="none"
              stroke={mix(C.ink, 0.25)}
              strokeWidth={2}
            />
            <path
              d={tracePath(sim.t, sim.x, X, Y, 2, k + 1)}
              fill="none"
              stroke={C.ink}
              strokeWidth={2.2}
            />
            <circle
              cx={X(sim.t[k])}
              cy={Y(x)}
              r={4.5}
              fill={C.ink}
              stroke={C.surface}
              strokeWidth={1.5}
            />
          </g>
          {slope > 0 && long.settled && gap > 0.004 && (
            <g>
              <line
                x1={PT.x1 - 10}
                x2={PT.x1 - 10}
                y1={Y(TARGET)}
                y2={Y(long.final)}
                stroke={C.b}
                strokeWidth={2.4}
              />
              <line
                x1={PT.x1 - 16}
                x2={PT.x1 - 4}
                y1={Y(long.final)}
                y2={Y(long.final)}
                stroke={C.b}
                strokeWidth={2}
              />
              <Label
                x={PT.x1 - 18}
                y={
                  Y(long.final) - Y(TARGET) < 26
                    ? Y(TARGET) - 8
                    : (Y(TARGET) + Y(long.final)) / 2 + 4
                }
                anchor="end"
                color={C.b}
                weight={600}
                size={fs}
              >
                {`gap ${(gap * 100).toFixed(1)} cm`}
              </Label>
            </g>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
