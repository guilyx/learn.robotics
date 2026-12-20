"use client";

import { useRef, useState } from "react";
import {
  Label,
  Readout,
  RobotGlyph,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * Two robots in exactly the same pose. Press play: where they go depends on how fast
 * each one is moving and turning, which a pose alone doesn't tell you.
 */

const W = 560;
const H = 300;
const PX = 70;
const X = scaleLinear([0, 8], [0, 8 * PX]);
const Y = scaleLinear([0, H / PX], [H, 0]);
const START = { x: 1.2, y: 2.1, theta: 0.15 };
const DURATION = 3;

function poseAt(v: number, omega: number, t: number) {
  // exact motion at constant speed and turn rate (a straight line or an arc)
  if (Math.abs(omega) < 1e-6)
    return { x: START.x + v * t * Math.cos(START.theta), y: START.y + v * t * Math.sin(START.theta), theta: START.theta };
  const th = START.theta + omega * t;
  return {
    x: START.x + (v / omega) * (Math.sin(th) - Math.sin(START.theta)),
    y: START.y - (v / omega) * (Math.cos(th) - Math.cos(START.theta)),
    theta: th,
  };
}

export function SameSpotDifferentFuture() {
  const [vb, setVb] = useState(1.3);
  const [wb, setWb] = useState(0.9);
  const [t, setT] = useState(0);
  const [running, setRunning] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const A = { v: 1.0, w: 0 };

  useAnimationFrame((dt) => {
    setT((x) => {
      if (x + dt >= DURATION) {
        setRunning(false);
        return DURATION;
      }
      return x + dt;
    });
  }, running && inView);

  const path = (v: number, w: number) =>
    Array.from({ length: 61 }, (_, i) => {
      const p = poseAt(v, w, (i / 60) * t);
      return `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`;
    }).join(" ");
  const pa = poseAt(A.v, A.w, t);
  const pb = poseAt(vb, wb, t);

  return (
    <VizFrame
      title="Same spot, different futures"
      hint="Set robot B's speeds, then play"
      readouts={
        <>
          <Readout label="A" value={`v ${A.v.toFixed(1)} m/s · ω ${A.w.toFixed(1)} rad/s`} />
          <Readout label="B" value={`v ${vb.toFixed(1)} m/s · ω ${wb.toFixed(1)} rad/s`} color={C.signal} />
          <Readout label="time" value={`${t.toFixed(1)} s`} />
        </>
      }
      controls={
        <>
          <Slider label="B's speed v" value={vb} min={0} max={2} step={0.1} onChange={(v) => { setVb(v); setT(0); }} format={(v) => `${v.toFixed(1)} m/s`} />
          <Slider label="B's turn rate ω" value={wb} min={-1.5} max={1.5} step={0.1} onChange={(v) => { setWb(v); setT(0); }} format={(v) => `${v.toFixed(1)} rad/s`} color={C.grad} />
          <div className="flex items-end gap-2">
            <VizButton variant="primary" disabled={running} onClick={() => { setT(0); setRunning(true); }}>
              Play 3 seconds
            </VizButton>
            <VizButton onClick={() => { setT(0); setRunning(false); }}>Rewind</VizButton>
          </div>
        </>
      }
      caption="At the start both robots sit at x = 1.2 m, y = 2.1 m, facing the same way. Same pose, but not the same state."
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Two robots starting from the same pose">
          {Array.from({ length: 9 }, (_, i) => (
            <line key={`v${i}`} x1={X(i)} x2={X(i)} y1={0} y2={H} stroke={C.line} />
          ))}
          {Array.from({ length: 5 }, (_, i) => (
            <line key={`h${i}`} y1={Y(i)} y2={Y(i)} x1={0} x2={W} stroke={C.line} />
          ))}
          <path d={path(A.v, A.w)} fill="none" stroke={C.ink3} strokeWidth={2} strokeDasharray="5 5" />
          <path d={path(vb, wb)} fill="none" stroke={C.signal} strokeWidth={2.2} />
          <RobotGlyph x={X(pa.x)} y={Y(pa.y)} theta={pa.theta} r={14} />
          <RobotGlyph x={X(pb.x)} y={Y(pb.y)} theta={pb.theta} r={14} color={C.signal} />
          <Label x={X(pa.x)} y={Y(pa.y) + 32} color={C.ink2} weight={600}>
            A
          </Label>
          <Label x={X(pb.x)} y={Y(pb.y) - 22} color={C.signal} weight={600}>
            B
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}
