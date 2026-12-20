"use client";

import { useMemo, useRef, useState } from "react";
import {
  Axes,
  Label,
  Readout,
  Segmented,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { deg, leanToGo } from "./rolling";
import { BalanceBody } from "./BalanceBody";

/**
 * Ask a balancing robot to drive 1 m forward. A controller that watches position, speed, tilt and
 * tilt rate gets it there, but only by rolling backwards first: it has to lean forward before it
 * can accelerate forward, and the only way to tip the body forward is to pull the wheels back.
 */

const W = 560;
const H = 378;
const GROUND = 186;
const SX = scaleLinear([-0.6, 2.1], [10, 550]);
const K = (SX(1) - SX(0)) / 1; // px per metre
const TARGET = 1;
const T_END = 5;
const P1 = { x0: 72, x1: 262, y0: 326, y1: 230 };
const P2 = { x0: 358, x1: 550, y0: 326, y1: 230 };

const MODES = [
  { value: 2, label: "Gentle" },
  { value: 3, label: "Normal" },
  { value: 4, label: "Brisk" },
];

export function LeanToGo({ initial = 3 }: { initial?: number }) {
  const [p, setP] = useState(Number(initial));
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();

  const traj = useMemo(() => leanToGo(p, TARGET, T_END), [p]);
  const stats = useMemo(() => {
    let minX = 0, tMin = 0, maxTh = 0, settle = 0;
    for (const s of traj) {
      if (s.x < minX) {
        minX = s.x;
        tMin = s.t;
      }
      maxTh = Math.max(maxTh, s.th);
      if (Math.abs(s.x - TARGET) > 0.02) settle = s.t;
    }
    return { minX, tMin, maxTh, settle };
  }, [traj]);

  useAnimationFrame(
    (dt) =>
      setT((v) => {
        if (v + dt >= T_END) {
          setPlaying(false);
          return T_END;
        }
        return v + dt;
      }),
    playing && inView,
  );

  const idx = Math.min(traj.length - 1, Math.round((t / T_END) * (traj.length - 1)));
  const now = traj[idx];
  const shown = traj.slice(0, idx + 1).filter((_, i) => i % 3 === 0 || i === idx);

  const X1 = scaleLinear([0, T_END], [P1.x0, P1.x1]);
  const Y1 = scaleLinear([-0.2, 1.2], [P1.y0, P1.y1]);
  const X2 = scaleLinear([0, T_END], [P2.x0, P2.x1]);
  const Y2 = scaleLinear([-8, 14], [P2.y0, P2.y1]);
  const done = t >= stats.tMin + 0.05;

  return (
    <VizFrame
      title="Lean to go"
      hint="Press Go 1 m"
      readouts={
        <>
          <Readout label="rolls back first" value={done ? `${(-stats.minX * 100).toFixed(1)} cm` : "–"} color={C.ink} big />
          <Readout label="leans forward up to" value={t > 0.6 ? `${deg(stats.maxTh).toFixed(1)}°` : "–"} />
          <Readout label="within 2 cm after" value={t >= stats.settle ? `${stats.settle.toFixed(1)} s` : "–"} />
        </>
      }
      controls={
        <>
          <Segmented
            label="How quickly it should get there"
            options={MODES}
            value={p}
            onChange={(v) => {
              setP(v);
              setT(0);
              setPlaying(false);
            }}
          />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              disabled={playing}
              onClick={() => {
                if (reduced) {
                  setT(T_END);
                  return;
                }
                setT(0);
                setPlaying(true);
              }}
            >
              Go 1 m
            </VizButton>
            <VizButton
              onClick={() => {
                setT(0);
                setPlaying(false);
              }}
            >
              Reset
            </VizButton>
          </div>
        </>
      }
      caption="The controller feeds back all four numbers: position, speed, tilt and tilt rate. Position and tilt are drawn in ink, the target in blue."
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A balancing robot driving one metre forward, with plots of its position and tilt">
          <line x1={0} x2={W} y1={GROUND} y2={GROUND} stroke={C.lineStrong} strokeWidth={2} />
          {[-0.5, 0, 0.5, 1, 1.5, 2].map((k) => (
            <g key={k}>
              <line x1={SX(k)} x2={SX(k)} y1={GROUND} y2={GROUND + 8} stroke={C.lineStrong} />
              <text x={SX(k)} y={GROUND + 21} textAnchor="middle" fontSize={12} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
                {`${k} m`}
              </text>
            </g>
          ))}
          {/* the target */}
          <line x1={SX(TARGET)} x2={SX(TARGET)} y1={GROUND} y2={34} stroke={C.a} strokeWidth={2} strokeDasharray="5 4" />
          <path d={`M${SX(TARGET)} 34 l26 8 l-26 8 Z`} fill={C.a} />
          <Label x={SX(TARGET) + 32} y={46} anchor="start" color={C.a} weight={600} size={12}>
            go here
          </Label>
          <line x1={SX(0)} x2={SX(0)} y1={GROUND} y2={GROUND - 150} stroke={C.ink3} strokeDasharray="2 4" />
          <BalanceBody cx={SX(now.x)} ground={GROUND} k={K} th={now.th} x={now.x} />

          {/* position over time */}
          <Axes x={X1} y={Y1} xTicks={[0, 1, 2, 3, 4, 5]} yTicks={[0, 0.5, 1]} xLabel="time (s)" yLabel="position (m)" />
          <line x1={P1.x0} x2={P1.x1} y1={Y1(TARGET)} y2={Y1(TARGET)} stroke={C.a} strokeWidth={1.4} strokeDasharray="5 4" />
          <path d={shown.map((s, i) => `${i ? "L" : "M"}${X1(s.t).toFixed(1)} ${Y1(s.x).toFixed(1)}`).join(" ")} fill="none" stroke={C.ink} strokeWidth={2} />
          {done && (
            <g>
              <circle cx={X1(stats.tMin)} cy={Y1(stats.minX)} r={4} fill={C.ink} />
              <Label x={X1(stats.tMin) + 8} y={Y1(stats.minX) + 16} anchor="start" color={C.ink2} weight={600} size={12}>
                backwards first
              </Label>
            </g>
          )}

          {/* tilt over time */}
          <Axes x={X2} y={Y2} xTicks={[0, 1, 2, 3, 4, 5]} yTicks={[-5, 0, 5, 10]} xLabel="time (s)" yLabel="tilt (°)" />
          <path d={shown.map((s, i) => `${i ? "L" : "M"}${X2(s.t).toFixed(1)} ${Y2(deg(s.th)).toFixed(1)}`).join(" ")} fill="none" stroke={C.ink} strokeWidth={2} />
        </svg>
      </div>
    </VizFrame>
  );
}
