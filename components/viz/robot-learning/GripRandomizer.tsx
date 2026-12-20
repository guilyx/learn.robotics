"use client";

import { useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Readout,
  RobotGlyph,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useReadableFontSize,
  useSvgIds,
  Obstacle,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { DOCK, RANDOM_FLOORS, SHELF, SIM_FLOOR, dockTime, motion, train } from "./grip";

/**
 * Domain randomisation with a one-number policy: "brake when the dock is closer than b". Train it
 * in simulation on one floor or on ten random floors, then run it in the simulator and on a real
 * floor whose grip you choose.
 */

const W = 560;
const X = scaleLinear([0.8, 2.8], [34, W - 22]);
const GRIP = scaleLinear([0.2, 1.0], [70, W - 40]);
const AXIS_Y = 42;
const LANES = [168, 278];
const H = 330;
const T0 = 0.95 / 2; // the animation starts when the robot is 0.95 m from the start (just in view)
const B_SINGLE = train([SIM_FLOOR]);
const B_RANDOM = train(RANDOM_FLOORS);

export function GripRandomizer() {
  const [mode, setMode] = useState<"single" | "random">("single");
  const [real, setReal] = useState(0.4);
  const [t, setT] = useState(T0);
  const [running, setRunning] = useState(false);
  const [ran, setRan] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11, 16);

  const b = mode === "single" ? B_SINGLE : B_RANDOM;
  const floors = mode === "single" ? [SIM_FLOOR] : RANDOM_FLOORS;
  const lanes = [
    { title: `In the simulator (grip ${SIM_FLOOR})`, grip: SIM_FLOOR },
    { title: `On the real floor (grip ${real.toFixed(2)})`, grip: real },
  ];
  const tEnd = Math.max(...lanes.map((l) => Math.min(6, Number.isFinite(dockTime(b, l.grip)) ? dockTime(b, l.grip) : 3))) + 0.5;

  useAnimationFrame((dt) => {
    setT((v) => {
      if (v + dt >= tEnd) {
        setRunning(false);
        setRan(true);
        return tEnd;
      }
      return v + dt;
    });
  }, running && inView);

  const reset = () => {
    setT(T0);
    setRunning(false);
    setRan(false);
  };

  const result = (grip: number) => {
    const time = dockTime(b, grip);
    return Number.isFinite(time) ? { text: `docked in ${time.toFixed(2)} s`, color: C.good } : { text: "hit the shelf", color: C.b };
  };

  return (
    <VizFrame
      title="Train in simulation, test for real"
      hint="Pick the training floors, then run"
      readouts={
        <>
          <Readout label="learned: brake when the dock is closer than" value={`${b.toFixed(2)} m`} color={C.signal} big />
          {ran && <Readout label="simulator" value={result(SIM_FLOOR).text} color={result(SIM_FLOOR).color} />}
          {ran && <Readout label="real floor" value={result(real).text} color={result(real).color} />}
        </>
      }
      controls={
        <>
          <Segmented
            label="Train in simulation on"
            options={[
              { value: "single", label: "One floor (grip 0.8)" },
              { value: "random", label: "10 random floors" },
            ]}
            value={mode}
            onChange={(v) => {
              setMode(v);
              reset();
            }}
          />
          <Slider
            label="Grip of the real floor"
            value={real}
            min={0.2}
            max={1}
            step={0.01}
            onChange={(v) => {
              setReal(v);
              reset();
            }}
            format={(v) => v.toFixed(2)}
          />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              disabled={running}
              onClick={() => {
                setT(T0);
                setRan(false);
                setRunning(true);
              }}
            >
              Run both
            </VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
        </>
      }
      caption="Grip is the floor's friction coefficient: it caps braking at grip × 9.81 m/s² (and the motors cap it at 6 m/s²). Each robot drives at 2 m/s."
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Two robots braking to a dock, one in simulation and one on a real floor">
          <HatchDefs id={ids.hatch} />
          <defs>
            <clipPath id={`${ids.hatch}-lane`}>
              <rect x={X(0.8) - 2} y={0} width={W} height={H} />
            </clipPath>
          </defs>
          <g ref={fsRef}>
            {/* the grip axis: which floors it trained on, and the real one */}
            <text x={GRIP(0.2) - 8} y={AXIS_Y + fs * 0.35} textAnchor="end" fontSize={fs} fill={C.ink2}>
              grip
            </text>
            <line x1={GRIP(0.2)} x2={GRIP(1)} y1={AXIS_Y} y2={AXIS_Y} stroke={C.lineStrong} />
            {[0.2, 0.4, 0.6, 0.8, 1.0].map((g) => (
              <g key={g}>
                <line x1={GRIP(g)} x2={GRIP(g)} y1={AXIS_Y - 3} y2={AXIS_Y + 3} stroke={C.lineStrong} />
                <text x={GRIP(g)} y={AXIS_Y + 8 + fs} textAnchor="middle" fontSize={fs * 0.9} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
                  {g.toFixed(1)}
                </text>
              </g>
            ))}
            {floors.map((g, i) => {
              const dup = floors.slice(0, i).filter((h) => h === g).length;
              return <circle key={i} cx={GRIP(g)} cy={AXIS_Y - 9 - dup * 9} r={4} fill={C.a} stroke={C.surface} strokeWidth={1.2} />;
            })}
            <Label x={GRIP(mode === "single" ? 0.8 : 0.6)} y={AXIS_Y - 26} color={C.a} size={fs * 0.95} weight={600}>
              {mode === "single" ? "trained on" : "trained on these 10"}
            </Label>
            <path d={`M${GRIP(real)} ${AXIS_Y + 9 + fs * 1.2} l-6 10 h12 z`} fill={C.ink} />
            <Label x={GRIP(real)} y={AXIS_Y + 24 + fs * 2} color={C.ink} size={fs * 0.95} weight={600}>
              real floor
            </Label>

            {lanes.map((lane, li) => {
              const y = LANES[li];
              const m = motion(b, lane.grip, t);
              return (
                <g key={li}>
                  <text x={X(0.8)} y={y - 40} fontSize={fs} fontWeight={600} fill={C.ink}>
                    {lane.title}
                  </text>
                  <line x1={X(0.8)} x2={X(DOCK + SHELF)} y1={y + 16} y2={y + 16} stroke={C.lineStrong} />
                  {[1, 1.5, 2, 2.5].map((d) => (
                    <g key={d}>
                      <line x1={X(d)} x2={X(d)} y1={y + 16} y2={y + 21} stroke={C.lineStrong} />
                      <text x={X(d)} y={y + 24 + fs} textAnchor="middle" fontSize={fs * 0.85} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
                        {d} m
                      </text>
                    </g>
                  ))}
                  <Obstacle x={X(DOCK + SHELF)} y={y - 26} width={X(2.8) - X(DOCK + SHELF)} height={42} hatchId={ids.hatch} />
                  <line x1={X(DOCK)} x2={X(DOCK)} y1={y - 24} y2={y + 16} stroke={C.a} strokeWidth={2} strokeDasharray="4 3" />
                  <line x1={X(DOCK - b)} x2={X(DOCK - b)} y1={y - 8} y2={y + 16} stroke={C.signal} strokeWidth={1.5} strokeDasharray="2 3" />
                  <Label x={X(DOCK - b) - 4} y={y - 12} anchor="end" color={C.signal} size={fs * 0.9} weight={600}>
                    brake
                  </Label>
                  <g clipPath={`url(#${ids.hatch}-lane)`}>
                    <RobotGlyph x={X(m.x) - 11} y={y} theta={0} r={11} />
                  </g>
                  {m.crashed && (
                    <Label x={X(DOCK + SHELF) - 4} y={y - 30} anchor="end" color={C.b} size={fs} weight={700}>
                      crash!
                    </Label>
                  )}
                </g>
              );
            })}
            <Label x={X(DOCK)} y={LANES[0] - 28} color={C.a} size={fs * 0.9} weight={600}>
              dock
            </Label>
          </g>
        </svg>
      </div>
    </VizFrame>
  );
}
