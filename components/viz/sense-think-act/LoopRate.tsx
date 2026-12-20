"use client";

import { useMemo, useRef, useState } from "react";
import {
  Legend,
  Readout,
  RobotGlyph,
  Segmented,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { wrapAngle } from "@/lib/sim";

/**
 * A line-following robot whose loop runs at a rate you choose. Between loops it keeps doing
 * whatever it last decided. Slow loops react late, overshoot and lose the line.
 */

const W = 560;
const H = 170;
// Same scale on both axes (51.2 px per metre), so headings look right.
const X = scaleLinear([0, 10], [24, W - 24]);
const Y = scaleLinear([-H / 2 / 51.2, H / 2 / 51.2], [H, 0]);
const V = 1.2; // m/s, forward speed
const K = 16; // steering per metre of sideways error
const KH = 6; // steering per radian of heading error
const LOST = 0.7; // m off the line counts as lost

const lineY = (x: number) => 0.5 * Math.sin(1.1 * x);
const lineHeading = (x: number) => Math.atan(0.55 * Math.cos(1.1 * x));

type Sample = { t: number; x: number; y: number; theta: number };

function simulate(rate: number) {
  const dt = 0.004;
  let x = 0, y = 0.35, theta = 0, omega = 0, t = 0, nextLoop = 0;
  const path: Sample[] = [];
  const loops: Sample[] = [];
  let lostAt: number | null = null;
  let sumErr = 0, n = 0;
  while (x < 10 && t < 20) {
    if (t >= nextLoop - 1e-9) {
      // sense → think → act
      const err = y - lineY(x);
      omega = Math.max(-2.5, Math.min(2.5, -K * err - KH * wrapAngle(theta - lineHeading(x))));
      loops.push({ t, x, y, theta });
      nextLoop += 1 / rate;
    }
    x += V * Math.cos(theta) * dt;
    y += V * Math.sin(theta) * dt;
    theta = wrapAngle(theta + omega * dt);
    t += dt;
    if (path.length === 0 || t - path[path.length - 1].t >= 0.02) path.push({ t, x, y, theta });
    const e = Math.abs(y - lineY(x));
    if (t > 1.5) {
      sumErr += e;
      n++;
    }
    if (e > LOST && lostAt === null) {
      lostAt = t;
      break;
    }
  }
  return { path, loops, lostAt, meanErr: n ? sumErr / n : 0 };
}

export function LoopRate({ initialRate = 10 }: { initialRate?: number }) {
  const [rate, setRate] = useState(Number(initialRate));
  const sim = useMemo(() => simulate(rate), [rate]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const end = sim.path[sim.path.length - 1].t;

  useAnimationFrame(
    (dt) => setT((v) => (v + dt > end + 1.2 ? 0 : v + dt)),
    playing && inView,
  );

  const idx = Math.min(sim.path.length - 1, Math.max(0, Math.round((Math.min(t, end) / end) * (sim.path.length - 1))));
  const here = sim.path[idx];
  const shown = sim.path.slice(0, idx + 1);
  const line = Array.from({ length: 201 }, (_, i) => {
    const x = (i / 200) * 10;
    return `${i ? "L" : "M"}${X(x).toFixed(1)} ${Y(lineY(x)).toFixed(1)}`;
  }).join(" ");

  return (
    <VizFrame
      title="How often should the loop run?"
      hint="Change the loop rate"
      readouts={
        <>
          <Readout label="loop" value={`${rate} times a second`} />
          <Readout
            label={sim.lostAt === null ? "average miss" : "result"}
            value={sim.lostAt === null ? `${(sim.meanErr * 100).toFixed(0)} cm` : `lost the line at ${sim.lostAt.toFixed(1)} s`}
            color={sim.lostAt === null ? (sim.meanErr < 0.05 ? C.good : C.gradInk) : C.b}
          />
        </>
      }
      controls={
        <>
          <Segmented
            label="Loop rate (times a second, Hz)"
            options={[1, 2, 3, 5, 10, 30].map((r) => ({ value: r, label: String(r) }))}
            value={rate}
            onChange={(r) => {
              setRate(r);
              setT(0);
            }}
          />
          <div className="flex items-end gap-2">
            <VizButton onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</VizButton>
            <VizButton onClick={() => setT(0)}>Restart</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: "the line", shape: "line" },
            { color: C.signal, label: "the robot's path", shape: "line" },
            { color: C.signal, label: "a loop: it measured and decided here" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot following a curved line">
          <path d={line} fill="none" stroke={C.a} strokeWidth={10} strokeOpacity={0.18} strokeLinecap="round" />
          <path d={line} fill="none" stroke={C.a} strokeWidth={2} />
          <path
            d={shown.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" ")}
            fill="none"
            stroke={C.signal}
            strokeWidth={2.2}
          />
          {sim.loops
            .filter((l) => l.t <= Math.min(t, end))
            .map((l, i) => (
              <circle key={i} cx={X(l.x)} cy={Y(l.y)} r={rate > 10 ? 1.6 : 3.2} fill={C.signal} stroke={C.surface} strokeWidth={1} />
            ))}
          {sim.lostAt !== null && t >= end && (
            <text x={X(here.x)} y={Y(here.y) + (here.y > 0 ? -22 : 30)} textAnchor="middle" fontSize={13} fontWeight={600} fill={C.b}>
              lost the line
            </text>
          )}
          <RobotGlyph x={X(here.x)} y={Y(here.y)} theta={here.theta} r={11} />
        </svg>
      </div>
    </VizFrame>
  );
}
