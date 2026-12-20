"use client";

import { useRef, useState } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Obstacle,
  Readout,
  RobotGlyph,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useSvgIds,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * On-off control meets momentum. The robot drives at full speed and only starts braking
 * when its range sensor says the wall is closer than your threshold. Braking takes distance.
 */

const W = 560;
const H = 330;
const WALL = 3.0;
const GOAL_GAP = 0.5; // stop 0.5 m from the wall
const V0 = 1.0; // m/s
const DECEL = 2.0; // m/s², hardest braking
const BRAKE_DIST = (V0 * V0) / (2 * DECEL); // 0.25 m
const X = scaleLinear([0, 3.2], [62, W - 16]);
const TRACK_Y = 96;
const PY = scaleLinear([0, 1.2], [H - 40, 168]);

function motion(threshold: number, t: number) {
  const xb = WALL - threshold; // where braking starts
  const tb = xb / V0;
  if (t <= tb) return { x: V0 * t, v: V0 };
  const tau = Math.min(t - tb, V0 / DECEL);
  const x = xb + V0 * tau - 0.5 * DECEL * tau * tau;
  const v = Math.max(0, V0 - DECEL * tau);
  if (x >= WALL - 0.12) return { x: WALL - 0.12, v: 0, crashed: true }; // robot radius
  return { x, v };
}

export function BrakingStop({ initial = 0.5 }: { initial?: number }) {
  const [threshold, setThreshold] = useState(Number(initial));
  const [t, setT] = useState(99);
  const [running, setRunning] = useState(false);
  const [driven, setDriven] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();

  const xb = WALL - threshold;
  const tEnd = xb / V0 + V0 / DECEL;
  const final = motion(threshold, tEnd + 1);
  const crashed = threshold < BRAKE_DIST + 0.12;
  const gap = WALL - final.x;
  const now = motion(threshold, Math.min(t, tEnd + 1));

  useAnimationFrame((dt) => {
    setT((v) => {
      if (v + dt >= tEnd + 0.4) {
        setRunning(false);
        setDriven(true);
        return tEnd + 1;
      }
      return v + dt;
    });
  }, running && inView);

  // speed profile v(x)
  const prof: string[] = [];
  for (let i = 0; i <= 160; i++) {
    const x = (i / 160) * WALL;
    let v = x <= xb ? V0 : Math.sqrt(Math.max(0, V0 * V0 - 2 * DECEL * (x - xb)));
    if (crashed && x > WALL - 0.12) v = 0;
    if (x > final.x + 1e-6 && !crashed) break;
    prof.push(`${i ? "L" : "M"}${X(x).toFixed(1)} ${PY(v).toFixed(1)}`);
  }
  if (!crashed) prof.push(`L${X(final.x).toFixed(1)} ${PY(0).toFixed(1)}`);

  return (
    <VizFrame
      title="Full speed, then brake"
      hint="Pick when to brake, then drive"
      readouts={
        <>
          <Readout label="braking takes" value={`${BRAKE_DIST.toFixed(2)} m`} color={C.gradInk} />
          <Readout
            label="stops"
            value={!driven ? "drive to find out" : crashed ? "hits the wall" : `${gap.toFixed(2)} m from the wall`}
            color={!driven ? C.ink3 : crashed ? C.b : Math.abs(gap - GOAL_GAP) < 0.03 ? C.good : C.ink}
            big
          />
        </>
      }
      controls={
        <>
          <Slider
            label="Brake when the wall is closer than"
            value={threshold}
            min={0.1}
            max={1.2}
            step={0.05}
            onChange={(v) => {
              setThreshold(v);
              setT(99);
              setRunning(false);
            }}
            format={(v) => `${v.toFixed(2)} m`}
          />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              disabled={running}
              onClick={() => {
                setT(0);
                setRunning(true);
              }}
            >
              Drive
            </VizButton>
          </div>
        </>
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot braking before a wall">
          <HatchDefs id={ids.hatch} />
          {/* track */}
          <line x1={X(0)} x2={X(WALL)} y1={TRACK_Y + 18} y2={TRACK_Y + 18} stroke={C.lineStrong} />
          <Obstacle x={X(WALL)} y={TRACK_Y - 60} width={X(3.2) - X(WALL)} height={78} hatchId={ids.hatch} />
          <Label x={X(WALL) - 6} y={TRACK_Y - 66} anchor="end" color={C.ink3} size={12}>
            wall
          </Label>
          {/* goal */}
          <line x1={X(WALL - GOAL_GAP)} x2={X(WALL - GOAL_GAP)} y1={TRACK_Y - 40} y2={TRACK_Y + 18} stroke={C.a} strokeWidth={2} strokeDasharray="4 4" />
          <Label x={X(WALL - GOAL_GAP)} y={TRACK_Y - 46} color={C.a} weight={600} size={12}>
            stop here
          </Label>
          {/* brake point */}
          <line x1={X(xb)} x2={X(xb)} y1={TRACK_Y + 10} y2={PY(0)} stroke={C.signal} strokeDasharray="2 4" />
          <Label x={X(xb)} y={TRACK_Y + 36} color={C.signal} weight={600} size={12}>
            brake!
          </Label>
          <RobotGlyph x={X(now.x)} y={TRACK_Y} theta={0} r={14} />

          {/* speed vs position */}
          <Axes
            x={X}
            y={PY}
            xTicks={[0, 0.5, 1, 1.5, 2, 2.5, 3]}
            yTicks={[0, 0.5, 1]}
            xLabel="Position (m)"
            yLabel="Speed (m/s)"
            format={(v) => String(v)}
          />
          <path d={prof.join(" ")} fill="none" stroke={C.grad} strokeWidth={2.6} />
          <circle cx={X(now.x)} cy={PY(now.v)} r={5} fill={C.grad} stroke={C.surface} strokeWidth={1.5} />
        </svg>
      </div>
    </VizFrame>
  );
}
