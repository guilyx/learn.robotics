"use client";

import { useRef, useState } from "react";
import { Label, Readout, RobotGlyph, Segmented, VizButton, VizFrame, scaleLinear, useAnimationFrame, useInView } from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * Two robots try to stop at a dock 2 m away. One drives for a fixed time (open loop),
 * the other measures its distance and stops when it gets there (closed loop).
 * Change the floor and the battery and see which one still arrives.
 */

const W = 560;
const H = 262;
const X = scaleLinear([-0.2, 3.0], [30, W - 20]);
const TARGET = 2;
const CMD = 0.5; // m/s commanded
const PLAN = TARGET / CMD; // the open-loop plan: drive 4 s
const LANES = [86, 200];

const FLOORS = { smooth: 1, carpet: 0.75, downhill: 1.2 } as const;
const BATTERY = { full: 1, low: 0.9 } as const;

export function OpenVsClosed() {
  const [floor, setFloor] = useState<keyof typeof FLOORS>("smooth");
  const [battery, setBattery] = useState<keyof typeof BATTERY>("full");
  const [t, setT] = useState(0);
  const [running, setRunning] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const k = FLOORS[floor] * BATTERY[battery];
  const speed = CMD * k;
  const tEnd = Math.max(PLAN, TARGET / speed) + 0.6;

  useAnimationFrame((dt) => {
    setT((v) => {
      const n = v + dt;
      if (n >= tEnd) {
        setRunning(false);
        return tEnd;
      }
      return n;
    });
  }, running && inView);

  // Open loop: drives for PLAN seconds, whatever happens.
  const open = speed * Math.min(t, PLAN);
  // Closed loop: keeps measuring; stops once the measured distance reaches the dock.
  const closed = Math.min(TARGET, speed * t);
  const done = t >= tEnd - 1e-6;

  const reset = (fn: () => void) => {
    fn();
    setT(0);
    setRunning(false);
  };

  const lane = (y: number, pos: number, title: string, rule: string) => (
    <g>
      <line x1={X(-0.2)} x2={X(3)} y1={y + 18} y2={y + 18} stroke={C.lineStrong} />
      {[0, 0.5, 1, 1.5, 2, 2.5, 3].map((m) => (
        <g key={m}>
          <line x1={X(m)} x2={X(m)} y1={y + 18} y2={y + 23} stroke={C.lineStrong} />
          <text x={X(m)} y={y + 36} textAnchor="middle" fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
            {m} m
          </text>
        </g>
      ))}
      {/* the dock */}
      <rect x={X(TARGET) + 12} y={y - 22} width={10} height={40} rx={3} fill={C.a} opacity={0.85} />
      <line x1={X(TARGET)} x2={X(TARGET)} y1={y - 26} y2={y + 18} stroke={C.a} strokeDasharray="3 4" />
      <Label x={X(-0.2) + 2} y={y - 48} anchor="start" color={C.ink} weight={600} size={13}>
        {title}
      </Label>
      <Label x={X(-0.2) + 2} y={y - 31} anchor="start" color={C.ink3} size={12}>
        {rule}
      </Label>
      <RobotGlyph x={X(pos)} y={y} theta={0} r={12} />
    </g>
  );

  const err = (p: number) => {
    const d = p - TARGET;
    if (Math.abs(d) < 0.02) return { text: "on the dock", color: C.good };
    return { text: `${Math.abs(d * 100).toFixed(0)} cm ${d < 0 ? "short" : "past"}`, color: C.b };
  };

  return (
    <VizFrame
      title="Drive 2 m to the dock"
      hint="Change the conditions, then drive"
      readouts={
        done ? (
          <>
            <Readout label="open loop" value={err(open).text} color={err(open).color} />
            <Readout label="closed loop" value={err(closed).text} color={err(closed).color} />
          </>
        ) : (
          <Readout label="time" value={`${t.toFixed(1)} s`} />
        )
      }
      controls={
        <>
          <Segmented
            label="Floor"
            options={[
              { value: "smooth", label: "Smooth" },
              { value: "carpet", label: "Carpet" },
              { value: "downhill", label: "Downhill" },
            ]}
            value={floor}
            onChange={(v) => reset(() => setFloor(v))}
          />
          <Segmented
            label="Battery"
            options={[
              { value: "full", label: "Full" },
              { value: "low", label: "Low" },
            ]}
            value={battery}
            onChange={(v) => reset(() => setBattery(v))}
          />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              onClick={() => {
                if (done) setT(0);
                setRunning(true);
              }}
              disabled={running}
            >
              Drive
            </VizButton>
            <VizButton onClick={() => reset(() => {})}>Reset</VizButton>
          </div>
        </>
      }
      caption={`Speed on this floor: ${speed.toFixed(2)} m/s (asked for 0.50).`}
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Open-loop and closed-loop robots driving to a dock">
          {lane(LANES[0], open, "Open loop", "Drive at 0.5 m/s for 4 s, then stop.")}
          {lane(LANES[1], closed, "Closed loop", "Measure the distance. Stop when it reads 2 m.")}
        </svg>
      </div>
    </VizFrame>
  );
}
