"use client";

import { useState } from "react";
import { Legend, Readout, RobotGlyph, Segmented, Slider, VizFrame, scaleLinear } from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * Simulating a robot that drives in a circle (1 m/s forward, turning 1 rad/s, so a 1 m circle),
 * one time step at a time. Big steps cut corners and drift away from where the robot really is;
 * small steps hug the true circle.
 */

const W = 560;
const H = 360;
const PX = 120;
const CX = W / 2;
const CY = H / 2 + 6;
const X = scaleLinear([-2, 2], [CX - 2 * PX, CX + 2 * PX]);
const Y = scaleLinear([-1.5, 1.5], [CY + 1.5 * PX, CY - 1.5 * PX]);
const V = 1;
const OMEGA = 1;
const LAP = (2 * Math.PI) / OMEGA;

type P = { x: number; y: number; theta: number };

/** Steps that fit exactly one lap, closest to the requested dt (so the end is comparable). */
const fitDt = (dt: number) => LAP / Math.max(3, Math.round(LAP / dt));

function simulate(dt: number, method: "euler" | "midpoint") {
  // start at the bottom of the circle centred on the origin, heading +x
  let p: P = { x: 0, y: -1, theta: 0 };
  const out: P[] = [p];
  const n = Math.round(LAP / dt);
  let worst = 0;
  for (let i = 0; i < n; i++) {
    if (method === "euler") {
      p = { x: p.x + V * Math.cos(p.theta) * dt, y: p.y + V * Math.sin(p.theta) * dt, theta: p.theta + OMEGA * dt };
    } else {
      const mid = p.theta + (OMEGA * dt) / 2;
      p = { x: p.x + V * Math.cos(mid) * dt, y: p.y + V * Math.sin(mid) * dt, theta: p.theta + OMEGA * dt };
    }
    out.push(p);
    // where the real robot is at the same moment
    const t = (i + 1) * dt;
    worst = Math.max(worst, Math.hypot(p.x - V * Math.sin(OMEGA * t), p.y + V * Math.cos(OMEGA * t)));
  }
  return { pts: out, worst };
}

export function EulerStepper({ initialDt = 0.5, showMethods = false }: { initialDt?: number; showMethods?: boolean }) {
  const [dt, setDt] = useState(Number(initialDt));
  const [method, setMethod] = useState<"euler" | "midpoint">("euler");
  const { pts, worst } = simulate(fitDt(dt), method);
  const end = pts[pts.length - 1];

  return (
    <VizFrame
      title="One lap, in time steps"
      hint="Change the time step"
      readouts={
        <>
          <Readout label="steps per lap" value={pts.length - 1} />
          <Readout
            label="furthest from the real robot"
            value={`${(worst * 100).toFixed(worst < 0.1 ? 1 : 0)} cm`}
            color={worst < 0.05 ? C.good : C.b}
            big
          />
        </>
      }
      controls={
        <>
          <Slider label="Time step dt" value={dt} min={0.02} max={1.2} step={0.02} onChange={setDt} format={(v) => `${fitDt(v).toFixed(2)} s`} />
          {showMethods && (
            <Segmented
              label="Update rule"
              options={[
                { value: "euler", label: "Euler" },
                { value: "midpoint", label: "Midpoint" },
              ]}
              value={method}
              onChange={setMethod}
            />
          )}
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.ink3, label: "the real path: a 1 m circle", shape: "line" },
            { color: C.signal, label: "the simulation, one dot per step", shape: "line" },
          ]}
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A simulated circular drive compared with the true circle">
        {[-1, 0, 1].map((g) => (
          <g key={g}>
            <line x1={X(g)} x2={X(g)} y1={Y(-1.5)} y2={Y(1.5)} stroke={C.line} />
            <line y1={Y(g)} y2={Y(g)} x1={X(-2)} x2={X(2)} stroke={C.line} />
          </g>
        ))}
        <circle cx={X(0)} cy={Y(0)} r={PX} fill="none" stroke={C.ink3} strokeWidth={2} strokeDasharray="6 6" />
        <path d={pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" ")} fill="none" stroke={C.signal} strokeWidth={2.2} />
        {pts.length < 140 &&
          pts.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={3.4} fill={C.signal} stroke={C.surface} strokeWidth={1.2} />)}
        <RobotGlyph x={X(0)} y={Y(-1)} theta={0} r={12} variant="ghost" />
        <RobotGlyph x={X(end.x)} y={Y(end.y)} theta={end.theta} r={12} color={C.signal} />
      </svg>
    </VizFrame>
  );
}
