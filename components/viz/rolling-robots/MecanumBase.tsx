"use client";

import { useRef, useState } from "react";
import {
  Arrow,
  FrameAxes,
  Label,
  Legend,
  Readout,
  Slider,
  VizButton,
  VizFrame,
  clamp,
  useAnimationFrame,
  useInView,
  useSvgDrag,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { MEC_WHEELS, mecanumWheelSpeeds, pathD, type Pose, type XY } from "./rolling";
import { Wheel } from "./parts";

/**
 * A four-wheel mecanum base. Drag the orange arrow to ask for a velocity (in the robot's own
 * frame: up is forward), add some spin with the slider, and read off the four wheel speeds.
 * Each wheel can only push along its rollers' diagonal (yellow); the four pushes add up to the motion.
 */

const W = 560;
const H = 340;
const LCX = 160; // static diagram centre
const LCY = 172;
const PX = 330; // px per metre in the diagram
const JPX = 200; // px per m/s for the command arrow
const VMAX = 0.5;
const BAR = 2.6; // px per rad/s
const PUSH = 3.2; // px per rad/s for the push arrows
// arena
const A = { x0: 318, x1: 548, y0: 18, y1: 322 };
const APX = 90; // px per metre in the arena
const AW = (A.x1 - A.x0) / APX;
const AH = (A.y1 - A.y0) / APX;
const START: Pose = { x: AW / 2, y: AH / 2, theta: Math.PI / 2 };

/** Body point (x forward, y left) in the diagram, robot facing up. */
const D = (bx: number, by: number) => ({ x: LCX - by * PX, y: LCY - bx * PX });

const PRESETS = [
  { label: "Forward", vx: 0.4, vy: 0, om: 0 },
  { label: "Sideways", vx: 0, vy: 0.4, om: 0 },
  { label: "Diagonal", vx: 0.3, vy: 0.3, om: 0 },
  { label: "Spin", vx: 0, vy: 0, om: 1 },
  { label: "Stop", vx: 0, vy: 0, om: 0 },
];

export function MecanumBase() {
  const [cmd, setCmd] = useState({ vx: 0.4, vy: 0 });
  const [omega, setOmega] = useState(0);
  const [pose, setPose] = useState<Pose>(START);
  const [trail, setTrail] = useState<XY[]>([{ x: START.x, y: START.y }]);
  const svg = useRef<SVGSVGElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);

  const drag = useSvgDrag(svg, (p) => {
    let vx = -(p.y - LCY) / JPX;
    let vy = -(p.x - LCX) / JPX;
    const m = Math.hypot(vx, vy);
    if (m > VMAX) {
      vx *= VMAX / m;
      vy *= VMAX / m;
    }
    if (Math.abs(vx) < 0.03) vx = 0;
    if (Math.abs(vy) < 0.03) vy = 0;
    setCmd({ vx, vy });
  });

  const speeds = mecanumWheelSpeeds(cmd.vx, cmd.vy, omega);
  const moving = Math.hypot(cmd.vx, cmd.vy) > 1e-6 || Math.abs(omega) > 1e-6;

  useAnimationFrame((dt) => {
    const c = Math.cos(pose.theta);
    const s = Math.sin(pose.theta);
    const m = 0.26; // keep the robot inside the arena
    const next = {
      x: clamp(pose.x + (c * cmd.vx - s * cmd.vy) * dt, m, AW - m),
      y: clamp(pose.y + (s * cmd.vx + c * cmd.vy) * dt, m, AH - m),
      theta: pose.theta + omega * dt,
    };
    setPose(next);
    setTrail((t) => {
      const last = t[t.length - 1];
      return Math.hypot(last.x - next.x, last.y - next.y) > 0.02 ? [...t.slice(-500), { x: next.x, y: next.y }] : t;
    });
  }, inView && moving);

  const AX = (x: number) => A.x0 + x * APX;
  const AY = (y: number) => A.y1 - y * APX;
  const tip = { x: LCX - cmd.vy * JPX, y: LCY - cmd.vx * JPX };

  return (
    <VizFrame
      title="Moving sideways"
      hint="Drag the orange arrow"
      readouts={
        <>
          <Readout label="vx (forward)" value={`${cmd.vx.toFixed(2)} m/s`} color={C.signal} />
          <Readout label="vy (left)" value={`${cmd.vy.toFixed(2)} m/s`} color={C.signal} />
          <Readout label="ω" value={`${omega.toFixed(1)} rad/s`} color={C.signal} />
        </>
      }
      controls={
        <>
          <Slider label="Spin ω" value={omega} min={-1.5} max={1.5} step={0.1} onChange={setOmega} format={(x) => `${x.toFixed(1)} rad/s`} />
          <div className="flex flex-wrap items-end gap-2">
            {PRESETS.map((p) => (
              <VizButton
                key={p.label}
                onClick={() => {
                  setCmd({ vx: p.vx, vy: p.vy });
                  setOmega(p.om);
                }}
              >
                {p.label}
              </VizButton>
            ))}
            <VizButton
              onClick={() => {
                setPose(START);
                setTrail([{ x: START.x, y: START.y }]);
              }}
            >
              Reset
            </VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "what you ask for, and each wheel's speed (rad/s)" },
            { color: C.grad, label: "the way each wheel pushes", shape: "line" },
            { color: C.ink3, label: "the robot's path (right)", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A mecanum robot base with its four wheel speeds, and the path it drives">
          {/* ── left: the base, its wheels and the command ── */}
          <circle cx={LCX} cy={LCY} r={VMAX * JPX} fill="none" stroke={C.line} strokeDasharray="3 5" />
          <rect x={D(0.26, 0).x - 0.12 * PX} y={D(0.26, 0).y} width={0.24 * PX} height={0.52 * PX} rx={10} fill={C.surface} stroke={C.ink} strokeWidth={2.2} />
          {MEC_WHEELS.map((w, i) => {
            const c = D(w.x, w.y);
            const sp = speeds[i];
            const left = w.y > 0;
            const front = w.x > 0;
            const bx = LCX + (left ? -1 : 1) * 130;
            // push direction: along the rollers' line at the floor, body (1, s)/√2 → screen (−s, −1)/√2
            const u = { x: -w.s * Math.SQRT1_2, y: -Math.SQRT1_2 };
            return (
              <g key={w.name}>
                <g transform={`translate(${c.x} ${c.y}) rotate(-90)`}>
                  <Wheel cx={0} cy={0} len={0.11 * PX} wid={0.045 * PX} kind="mecanum" s={w.s} />
                </g>
                {Math.abs(sp) > 0.05 && <Arrow from={c} to={{ x: c.x + u.x * sp * PUSH, y: c.y + u.y * sp * PUSH }} color={C.grad} width={3} head={9} />}
                {/* wheel speed bar */}
                <line x1={bx - 9} x2={bx + 9} y1={c.y} y2={c.y} stroke={C.lineStrong} strokeWidth={1.4} />
                <rect
                  x={bx - 6}
                  y={sp >= 0 ? c.y - sp * BAR : c.y}
                  width={12}
                  height={Math.abs(sp) * BAR}
                  fill={C.signal}
                  rx={2}
                />
                <Label x={bx + (left ? 12 : -12)} y={front ? c.y - 30 : c.y + 40} anchor={left ? "start" : "end"} color={C.ink2} weight={600} size={12} mono>
                  {`${w.name} ${sp >= 0 ? "+" : "−"}${Math.abs(sp).toFixed(1)}`}
                </Label>
              </g>
            );
          })}
          <Label x={LCX} y={D(0.36, 0).y - 4} color={C.ink3} size={12}>
            front
          </Label>
          {Math.hypot(cmd.vx, cmd.vy) > 0.01 && <Arrow from={{ x: LCX, y: LCY }} to={tip} color={C.signal} width={3.2} head={12} />}
          <g {...drag.handlers}>
            <circle cx={LCX} cy={LCY} r={VMAX * JPX + 14} fill="transparent" />
            <circle cx={tip.x} cy={tip.y} r={drag.dragging ? 9 : 7.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
          </g>

          {/* ── right: the robot driving ── */}
          <rect x={A.x0} y={A.y0} width={A.x1 - A.x0} height={A.y1 - A.y0} rx={12} fill={C.surface2} stroke={C.line} />
          {Array.from({ length: Math.floor(AW) }, (_, i) => (
            <line key={`gx${i}`} x1={AX(i + 1)} x2={AX(i + 1)} y1={A.y0} y2={A.y1} stroke={C.line} />
          ))}
          {Array.from({ length: Math.floor(AH) }, (_, i) => (
            <line key={`gy${i}`} y1={AY(i + 1)} y2={AY(i + 1)} x1={A.x0} x2={A.x1} stroke={C.line} />
          ))}
          {trail.length > 1 && <path d={pathD(trail, AX, AY)} fill="none" stroke={C.ink3} strokeWidth={2} />}
          <g transform={`translate(${AX(pose.x)} ${AY(pose.y)}) rotate(${(-pose.theta * 180) / Math.PI})`}>
            <rect x={-0.26 * APX} y={-0.12 * APX} width={0.52 * APX} height={0.24 * APX} rx={5} fill={C.surface} stroke={C.ink} strokeWidth={1.8} />
            {MEC_WHEELS.map((w) => (
              <Wheel key={w.name} cx={w.x * APX} cy={-w.y * APX} len={0.11 * APX} wid={0.05 * APX} kind="mecanum" s={w.s} />
            ))}
          </g>
          <FrameAxes x={AX(pose.x)} y={AY(pose.y)} theta={pose.theta} length={30} />
          <Label x={A.x0 + 10} y={A.y1 - 10} anchor="start" color={C.ink3} size={12}>
            grid: 1 m
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}

