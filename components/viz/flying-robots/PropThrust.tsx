"use client";

import { useRef, useState } from "react";
import {
  Arrow,
  Axes,
  Label,
  Legend,
  Readout,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { G, QUAD_WEIGHT, RPM_MAX, YAW_C, thrustFromRpm } from "./flight";

/**
 * One propeller on a motor. Thrust grows with the square of its speed, and every newton of thrust
 * comes with a little twist on the arm, the other way to the spin.
 */

const W = 560;
const H = 312;
const X = scaleLinear([0, RPM_MAX], [282, W - 18]);
const Y = scaleLinear([0, 7], [H - 60, 22]);
const HOVER = QUAD_WEIGHT / 4;
const PX_PER_N = 26; // arrow length per newton

export function PropThrust({ initialRpm = 3000 }: { initialRpm?: number }) {
  const [rpm, setRpm] = useState(Number(initialRpm));
  const [spin, setSpin] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const f = thrustFromRpm(rpm);

  // A slowed-down picture of the spin: a fixed fraction of the real rate, so faster looks faster.
  useAnimationFrame((dt) => setSpin((a) => (a + dt * (rpm / 60) * 0.12 * 2 * Math.PI) % (2 * Math.PI)), inView && !reduced && rpm > 0);

  const curve = Array.from({ length: 81 }, (_, i) => {
    const r = (i / 80) * RPM_MAX;
    return `${i ? "L" : "M"}${X(r).toFixed(1)} ${Y(thrustFromRpm(r)).toFixed(1)}`;
  }).join(" ");

  // side view of the propeller
  const cx = 140;
  const py = 206;
  const R = 84;
  const blade = R * Math.abs(Math.cos(spin));
  const air = Math.sqrt(f / 6.4); // downwash speed grows with rpm, so with √thrust

  return (
    <VizFrame
      title="One propeller"
      hint="Change the speed"
      readouts={
        <>
          <Readout label="thrust" value={`${f.toFixed(2)} N`} color={C.signal} big />
          <Readout label="holds up" value={`${Math.round((f / G) * 1000)} g`} />
          <Readout label="twist on the arm" value={`${(f * YAW_C).toFixed(3)} N·m`} />
        </>
      }
      controls={
        <>
          <Slider
            label="Propeller speed"
            value={rpm}
            min={0}
            max={RPM_MAX}
            step={100}
            onChange={setRpm}
            format={(v) => `${v.toFixed(0)} rpm`}
          />
          <div className="flex items-end gap-2">
            <VizButton onClick={() => setRpm((r) => Math.max(0, Math.round(r / 2 / 100) * 100))}>Halve speed</VizButton>
            <VizButton onClick={() => setRpm((r) => Math.min(RPM_MAX, r * 2))}>Double speed</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "thrust on the propeller", shape: "line" },
            { color: C.a, label: "air pushed down", shape: "line" },
            { color: C.a, label: "a quarter of a 1 kg quadrotor's weight", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A propeller's thrust against its speed">
          {/* arm and motor */}
          <line x1={14} x2={cx - 12} y1={py + 50} y2={py + 50} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />
          <rect x={cx - 13} y={py + 6} width={26} height={48} rx={4} fill={C.surface2} stroke={C.ink} strokeWidth={2} />
          <line x1={cx} x2={cx} y1={py + 6} y2={py - 4} stroke={C.ink} strokeWidth={3} />
          {/* downwash, between the propeller and the arm */}
          {f > 0.02 &&
            [-66, -36, 36, 66].map((dx) => (
              <Arrow key={dx} from={{ x: cx + dx, y: py + 6 }} to={{ x: cx + dx, y: py + 14 + 26 * air }} color={C.a} width={2} head={7} />
            ))}
          {/* propeller: a two-blade prop seen side-on */}
          <ellipse cx={cx} cy={py - 4} rx={R} ry={4} fill="none" stroke={C.line} strokeDasharray="3 4" />
          <line x1={cx - blade} x2={cx + blade} y1={py - 4} y2={py - 4} stroke={C.ink} strokeWidth={4} strokeLinecap="round" />
          <circle cx={cx} cy={py - 4} r={4} fill={C.ink} />
          {/* thrust */}
          {f > 0.02 && <Arrow from={{ x: cx, y: py - 8 }} to={{ x: cx, y: py - 8 - f * PX_PER_N }} color={C.signal} width={3.4} head={11} />}
          {f > 0.02 && (
            <Label x={cx + 10} y={py - 14 - f * PX_PER_N * 0.5} anchor="start" size={12} weight={600} color={C.signal}>
              thrust
            </Label>
          )}
          <Label x={14} y={H - 12} anchor="start" size={12} color={C.ink3}>
            seen from the side
          </Label>

          {/* thrust against speed */}
          <Axes
            x={X}
            y={Y}
            xTicks={[0, 2000, 4000, 6000, 8000]}
            yTicks={[0, 2, 4, 6]}
            xFormat={(v) => `${v / 1000}k`}
            xLabel="Speed (rpm)"
            yLabel="Thrust (N)"
          />
          <line x1={X(0)} x2={X(RPM_MAX)} y1={Y(HOVER)} y2={Y(HOVER)} stroke={C.a} strokeWidth={1.6} strokeDasharray="5 4" />
          <Label x={X(250)} y={Y(HOVER) - 6} anchor="start" size={12} color={C.a}>
            hover share: {HOVER.toFixed(2)} N
          </Label>
          <path d={curve} fill="none" stroke={C.ink2} strokeWidth={2} />
          <line x1={X(rpm)} x2={X(rpm)} y1={Y(0)} y2={Y(f)} stroke={C.signal} strokeDasharray="2 3" />
          <circle cx={X(rpm)} cy={Y(f)} r={6} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </svg>
      </div>
    </VizFrame>
  );
}
