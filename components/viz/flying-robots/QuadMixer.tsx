"use client";

import { useState } from "react";
import { Arrow, FrameAxes, Label, Readout, Segmented, Slider, VizButton, VizFrame } from "@/components/viz/kit";
import { C, mix as tint } from "@/lib/palette";
import { ArcArrow } from "./parts";
import { F_MAX, MOTORS, QUAD_WEIGHT, mix, rpmFromThrust, wrench } from "./flight";

/**
 * An X quadrotor from above, nose up the screen. Set the four motors directly, or set
 * thrust/roll/pitch/yaw and let the mixer work out the motors. The panel shows the total thrust
 * against the weight and the three torques, and which way the craft would tip and turn.
 */

const W = 330;
const H = 330;
const CX = 165;
const CY = 165;
const OFF = 74; // px from the centre to each rotor along each screen axis
const ROTOR_R = 44;
const HOVER = QUAD_WEIGHT / 4;

// screen position of each motor: body x (forward) is up the screen, body y (left) is left
const POS = MOTORS.map((m) => ({
  x: CX - (m.y > 0 ? OFF : -OFF),
  y: CY - (m.x > 0 ? OFF : -OFF),
}));

type Mode = "motors" | "commands";

const LIMITS = { thrust: 4 * F_MAX, roll: 0.6, pitch: 0.6, yaw: 0.12 };

export function QuadMixer({ initialMode = "motors" }: { initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode === "commands" ? "commands" : "motors");
  const [motors, setMotors] = useState([HOVER, HOVER, HOVER, HOVER]);
  const [cmd, setCmd] = useState({
    thrust: QUAD_WEIGHT,
    roll: 0,
    pitch: 0,
    yaw: 0,
  });

  const raw = mode === "motors" ? motors : mix(cmd.thrust, cmd.roll, cmd.pitch, cmd.yaw);
  const f = raw.map((v) => Math.min(F_MAX, Math.max(0, v)));
  const clipped = raw.map((v, i) => Math.abs(v - f[i]) > 1e-6);
  const w = wrench(f);
  const anyClip = clipped.some(Boolean);

  const climb = w.thrust - QUAD_WEIGHT;
  const tol = 0.05;
  const verdict = Math.abs(climb) < tol ? "hovers" : climb > 0 ? "climbs" : "sinks";

  // which way it tips (screen): roll + drops the right side, pitch + drops the nose
  const tipX = w.roll;
  const tipY = -w.pitch;
  const tipMag = Math.hypot(tipX, tipY);
  const tipLen = Math.min(70, (tipMag / 0.6) * 70);

  const rows: {
    label: string;
    value: number;
    max: number;
    unit: string;
    say: string;
  }[] = [
    {
      label: "Thrust − weight",
      value: climb,
      max: 15,
      unit: "N",
      say: verdict,
    },
    {
      label: "Roll torque",
      value: w.roll,
      max: 0.8,
      unit: "N·m",
      say: Math.abs(w.roll) < 0.005 ? "level" : w.roll > 0 ? "tips right" : "tips left",
    },
    {
      label: "Pitch torque",
      value: w.pitch,
      max: 0.8,
      unit: "N·m",
      say: Math.abs(w.pitch) < 0.005 ? "level" : w.pitch > 0 ? "nose down" : "nose up",
    },
    {
      label: "Yaw torque",
      value: w.yaw,
      max: 0.16,
      unit: "N·m",
      say: Math.abs(w.yaw) < 0.0005 ? "no turn" : w.yaw > 0 ? "turns left" : "turns right",
    },
  ];

  const resetAll = () => {
    setMotors([HOVER, HOVER, HOVER, HOVER]);
    setCmd({ thrust: QUAD_WEIGHT, roll: 0, pitch: 0, yaw: 0 });
  };

  return (
    <VizFrame
      title="Four motors, four commands"
      hint={mode === "motors" ? "Set each motor" : "Set the commands"}
      readouts={
        <>
          <Readout label="total thrust" value={`${w.thrust.toFixed(2)} N`} color={C.signal} />
          <Readout label="weight" value={`${QUAD_WEIGHT.toFixed(2)} N`} />
          {anyClip && <Readout label="limit" value="a motor is at its limit" color={C.b} />}
        </>
      }
      controls={
        <>
          <Segmented
            label="You control"
            options={[
              { value: "motors" as Mode, label: "Each motor" },
              { value: "commands" as Mode, label: "Thrust, roll, pitch, yaw" },
            ]}
            value={mode}
            onChange={setMode}
          />
          <div className="flex items-end gap-2">
            <VizButton onClick={resetAll}>Back to hover</VizButton>
          </div>
          {mode === "motors" ? (
            // front-left, front-right, then rear-left, rear-right, so the grid matches the picture
            [0, 1, 3, 2]
              .map((i) => MOTORS[i])
              .map((m) => {
                const i = MOTORS.indexOf(m);
                return (
                  <Slider
                    key={m.key}
                    label={`${m.name[0].toUpperCase()}${m.name.slice(1)} (${m.spin === "cw" ? "clockwise" : "counter-clockwise"})`}
                    value={motors[i]}
                    min={0}
                    max={F_MAX}
                    step={0.05}
                    onChange={(v) => setMotors((arr) => arr.map((x, j) => (j === i ? v : x)))}
                    format={(v) => `${v.toFixed(2)} N`}
                  />
                );
              })
          ) : (
            <>
              <Slider
                label="Thrust"
                value={cmd.thrust}
                min={0}
                max={LIMITS.thrust}
                step={0.05}
                onChange={(v) => setCmd((c) => ({ ...c, thrust: v }))}
                format={(v) => `${v.toFixed(2)} N`}
              />
              <Slider
                label="Roll (+ tips right)"
                value={cmd.roll}
                min={-LIMITS.roll}
                max={LIMITS.roll}
                step={0.01}
                onChange={(v) => setCmd((c) => ({ ...c, roll: v }))}
                format={(v) => `${v.toFixed(2)} N·m`}
              />
              <Slider
                label="Pitch (+ nose down)"
                value={cmd.pitch}
                min={-LIMITS.pitch}
                max={LIMITS.pitch}
                step={0.01}
                onChange={(v) => setCmd((c) => ({ ...c, pitch: v }))}
                format={(v) => `${v.toFixed(2)} N·m`}
              />
              <Slider
                label="Yaw (+ turns left)"
                value={cmd.yaw}
                min={-LIMITS.yaw}
                max={LIMITS.yaw}
                step={0.002}
                onChange={(v) => setCmd((c) => ({ ...c, yaw: v }))}
                format={(v) => `${v.toFixed(3)} N·m`}
              />
            </>
          )}
        </>
      }
      caption="Seen from above, nose up the screen. Front-left and rear-right spin clockwise; the other two spin counter-clockwise. Body axes: x forward, y left, z up out of the screen."
    >
      <div className="grid items-center gap-x-2 sm:grid-cols-[3fr_2fr]">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="mx-auto w-full max-w-[420px] select-none"
          role="img"
          aria-label="An X quadrotor from above with its four motor thrusts and the resulting torques"
        >
          {/* arms */}
          {POS.map((p, i) => (
            <line key={i} x1={CX} y1={CY} x2={p.x} y2={p.y} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />
          ))}
          {/* rotors */}
          {POS.map((p, i) => {
            const m = MOTORS[i];
            const share = f[i] / F_MAX;
            const cw = m.spin === "cw";
            return (
              <g key={m.key}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={ROTOR_R}
                  fill={tint(C.signal, 0.08 + 0.55 * share)}
                  stroke={clipped[i] ? C.b : C.ink2}
                  strokeWidth={clipped[i] ? 3 : 1.6}
                />
                <ArcArrow
                  cx={p.x}
                  cy={p.y}
                  r={ROTOR_R - 8}
                  from={cw ? 200 : 340}
                  to={cw ? 320 : 220}
                  color={C.ink2}
                  width={1.8}
                />
                <Label x={p.x} y={p.y + 2} size={13} weight={600} color={C.ink} mono>
                  {f[i].toFixed(2)} N
                </Label>
                <Label x={p.x} y={p.y + 18} size={11} color={C.ink3} mono>
                  {Math.round(rpmFromThrust(f[i]))} rpm
                </Label>
              </g>
            );
          })}
          {/* body */}
          <rect x={CX - 20} y={CY - 24} width={40} height={48} rx={10} fill={C.surface} stroke={C.ink} strokeWidth={2.4} />
          <path
            d={`M${CX - 8} ${CY - 14} L${CX} ${CY - 22} L${CX + 8} ${CY - 14}`}
            fill="none"
            stroke={C.ink}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <FrameAxes x={CX} y={CY + 130} theta={Math.PI / 2} length={24} />
          <Label x={CX} y={CY - 112} size={12} color={C.ink3}>
            front
          </Label>

          {/* what happens: tip arrow and yaw arc */}
          {tipMag > 0.005 && (
            <Arrow
              from={{ x: CX, y: CY }}
              to={{
                x: CX + (tipX / tipMag) * (18 + tipLen),
                y: CY + (tipY / tipMag) * (18 + tipLen),
              }}
              color={C.grad}
              width={4}
              head={12}
            />
          )}
          {Math.abs(w.yaw) > 0.0005 && (
            <ArcArrow
              cx={CX}
              cy={CY}
              r={46}
              from={w.yaw > 0 ? 60 : 120}
              to={
                w.yaw > 0
                  ? 60 - 30 - Math.min(110, (Math.abs(w.yaw) / 0.12) * 110)
                  : 120 + 30 + Math.min(110, (Math.abs(w.yaw) / 0.12) * 110)
              }
              color={C.grad}
              width={3.2}
              head={10}
            />
          )}
        </svg>
        {/* what the craft does */}
        <div className="px-5 pb-4 sm:py-2 sm:pr-5 sm:pl-0">
          <p className="mb-3 text-sm font-semibold text-ink">What the craft does</p>
          <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-1">
            {rows.map((r, i) => {
              const len = Math.max(-1, Math.min(1, r.value / r.max)) * 50;
              const quiet = r.say === "hovers" || r.say === "level" || r.say === "no turn";
              return (
                <div key={r.label}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-ink-2">{r.label}</span>
                    <span className="font-mono text-ink tabular-nums">
                      {r.value >= 0 ? "+" : "−"}
                      {Math.abs(r.value).toFixed(r.unit === "N" ? 2 : 3)} {r.unit}
                    </span>
                  </div>
                  <div className="relative mt-1 h-2.5 rounded-full bg-surface-2">
                    <span className="absolute top-[-3px] left-1/2 h-4 w-px bg-line-strong" />
                    <span
                      className="absolute top-0 h-2.5 rounded-sm"
                      style={{
                        left: `${len >= 0 ? 50 : 50 + len}%`,
                        width: `${Math.abs(len)}%`,
                        background: i === 0 ? C.signal : C.grad,
                      }}
                    />
                  </div>
                  <p className={`mt-1 text-sm font-semibold ${quiet ? "text-ink-3" : "text-ink"}`}>{r.say}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </VizFrame>
  );
}
