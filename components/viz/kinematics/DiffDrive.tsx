"use client";

import { useRef, useState } from "react";
import {
  Arrow,
  Label,
  Legend,
  Readout,
  RobotGlyph,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { arcPose, twist, type Pose } from "./kin";

/**
 * A differential-drive robot. Set the left and right wheel speeds; the robot drives a circle
 * around the instantaneous centre of curvature (ICC), which sits on the line of the axle.
 * The tips of the two wheel-speed arrows line up with the ICC.
 */

const W = 560;
const PX = 84;
const FW = W / PX; // 6.7 m
const FH = 4.0;
const H = Math.round(FH * PX);
const X = scaleLinear([0, FW], [0, W]);
const Y = scaleLinear([0, FH], [H, 0]);
const B = 0.4; // m between the wheels
const R_PX = (B / 2) * PX - 2.2; // body radius on screen, so the wheels sit exactly ±b/2 from the centre
const ARROW = 90; // px per m/s for the wheel-speed arrows
const START: Pose = { x: 2.3, y: 1.45, theta: 0 };
const T_MAX = 16;

const PRESETS = [
  { label: "Straight", vl: 0.4, vr: 0.4 },
  { label: "Spin", vl: -0.3, vr: 0.3 },
  { label: "Gentle left", vl: 0.35, vr: 0.5 },
  { label: "Tight right", vl: 0.5, vr: 0.2 },
];

export function DiffDrive({ vl0 = 0.4, vr0 = 0.4 }: { vl0?: number; vr0?: number }) {
  const [vl, setVl] = useState(Number(vl0));
  const [vr, setVr] = useState(Number(vr0));
  const [t, setT] = useState(0);
  const [running, setRunning] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const { v, omega } = twist(vl, vr, B);

  const inside = (p: Pose) => p.x > 0.2 && p.x < FW - 0.2 && p.y > 0.2 && p.y < FH - 0.2;

  useAnimationFrame((dt) => {
    setT((old) => {
      const next = old + dt;
      if (next > T_MAX || !inside(arcPose(START, v, omega, next))) return 0;
      return next;
    });
  }, running && inView && !reduced);

  const set = (l: number, r: number, go = running) => {
    setVl(l);
    setVr(r);
    setT(0);
    setRunning(go);
  };

  const pose = arcPose(START, v, omega, t);
  const cx = X(pose.x);
  const cy = Y(pose.y);
  const c = Math.cos(pose.theta);
  const s = Math.sin(pose.theta);
  // left is +90° from the heading (world), so in SVG it's (−sin, −cos)
  const half = R_PX + 2.2;
  const wl = { x: cx - s * half, y: cy - c * half };
  const wr = { x: cx + s * half, y: cy + c * half };
  const tipL = { x: wl.x + c * vl * ARROW, y: wl.y - s * vl * ARROW };
  const tipR = { x: wr.x + c * vr * ARROW, y: wr.y - s * vr * ARROW };

  const straight = Math.abs(omega) < 1e-9;
  const R = straight ? Infinity : v / omega; // signed: positive = centre on the left
  const icc = straight ? null : { x: pose.x - s * R, y: pose.y + c * R };
  const iccS = icc && { x: X(icc.x), y: Y(icc.y) };
  const iccVisible = iccS && iccS.x > -20 && iccS.x < W + 20 && iccS.y > -20 && iccS.y < H + 20;

  // the whole path for these wheel speeds: a straight line or a circle
  const path = straight
    ? (() => {
        const far = arcPose(START, 1, 0, 20);
        return `M${X(START.x)} ${Y(START.y)} L${X(far.x)} ${Y(far.y)}`;
      })()
    : (() => {
        const ic = { x: START.x - Math.sin(START.theta) * R, y: START.y + Math.cos(START.theta) * R };
        const r = Math.abs(R) * PX;
        return `M${X(ic.x) + r} ${Y(ic.y)} A${r} ${r} 0 1 0 ${X(ic.x) - r} ${Y(ic.y)} A${r} ${r} 0 1 0 ${X(ic.x) + r} ${Y(ic.y)}`;
      })();
  const trail = Array.from({ length: 80 }, (_, i) => arcPose(START, v, omega, (i / 79) * t))
    .map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`)
    .join(" ");

  const rText = straight ? "∞ (straight)" : Math.abs(R) < 0.005 ? "0 (spins on the spot)" : `${Math.abs(R).toFixed(2)} m`;

  return (
    <VizFrame
      title="Two wheels, one curve"
      hint="Set the wheel speeds, or pick a preset"
      readouts={
        <>
          <Readout label="v" value={`${v.toFixed(2)} m/s`} color={C.gradInk} />
          <Readout label="ω" value={`${omega.toFixed(2)} rad/s`} color={C.gradInk} />
          <Readout label="turn radius" value={rText} color={C.ink} big />
        </>
      }
      controls={
        <>
          <Slider label="Left wheel vL" value={vl} min={-0.5} max={0.5} step={0.05} onChange={(x) => set(x, vr)} format={(x) => `${x.toFixed(2)} m/s`} color={C.grad} />
          <Slider label="Right wheel vR" value={vr} min={-0.5} max={0.5} step={0.05} onChange={(x) => set(vl, x)} format={(x) => `${x.toFixed(2)} m/s`} color={C.grad} />
          <div className="flex flex-wrap items-end gap-2">
            {PRESETS.map((p) => (
              <VizButton key={p.label} onClick={() => set(p.vl, p.vr, !reduced)}>
                {p.label}
              </VizButton>
            ))}
          </div>
          <div className="flex items-end gap-2">
            <VizButton variant="primary" onClick={() => setRunning((r) => !r)} disabled={reduced}>
              {running ? "Pause" : "Drive"}
            </VizButton>
            <VizButton onClick={() => set(vl, vr, false)}>Reset</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.grad, label: "wheel speeds", shape: "line" },
            { color: C.signal, label: "the path these speeds make", shape: "line" },
            { color: C.ink2, label: "ICC: the point it turns around" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-wheeled robot driving an arc around its turning centre">
          {Array.from({ length: Math.floor(FW) + 1 }, (_, i) => (
            <line key={`v${i}`} x1={X(i)} x2={X(i)} y1={0} y2={H} stroke={C.line} />
          ))}
          {Array.from({ length: Math.floor(FH) + 1 }, (_, i) => (
            <line key={`h${i}`} y1={Y(i)} y2={Y(i)} x1={0} x2={W} stroke={C.line} />
          ))}
          <path d={path} fill="none" stroke={C.signal} strokeWidth={1.8} strokeDasharray="6 6" opacity={0.85} />
          {t > 0 && <path d={trail} fill="none" stroke={C.ink3} strokeWidth={2.2} />}

          {/* the axle line out to the ICC, and the line through the arrow tips */}
          {iccS && iccVisible && (
            <>
              <line x1={wl.x} y1={wl.y} x2={iccS.x} y2={iccS.y} stroke={C.ink3} strokeWidth={1.2} strokeDasharray="2 4" />
              <line x1={wr.x} y1={wr.y} x2={wl.x} y2={wl.y} stroke={C.ink3} strokeWidth={1.2} strokeDasharray="2 4" />
              {Math.abs(vr - vl) > 0.02 && (
                <path
                  d={`M${tipL.x} ${tipL.y} L${iccS.x} ${iccS.y} M${tipR.x} ${tipR.y} L${iccS.x} ${iccS.y}`}
                  stroke={C.grad}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  fill="none"
                />
              )}
              <circle cx={iccS.x} cy={iccS.y} r={4.5} fill={C.ink2} />
              <line x1={iccS.x - 10} x2={iccS.x + 10} y1={iccS.y} y2={iccS.y} stroke={C.ink2} strokeWidth={1.4} />
              <line x1={iccS.x} x2={iccS.x} y1={iccS.y - 10} y2={iccS.y + 10} stroke={C.ink2} strokeWidth={1.4} />
              <Label x={iccS.x + 10} y={iccS.y - 10} anchor="start" color={C.ink2} weight={600} size={12}>
                ICC
              </Label>
            </>
          )}
          {iccS && !iccVisible && (
            <Label x={10} y={18} anchor="start" color={C.ink3} size={12}>
              {`The ICC is ${Math.abs(R).toFixed(1)} m to the ${R > 0 ? "left" : "right"}, off the picture`}
            </Label>
          )}

          <RobotGlyph x={cx} y={cy} theta={pose.theta} r={R_PX} />
          {Math.abs(vl) > 0.01 && <Arrow from={wl} to={tipL} color={C.grad} width={3} head={9} />}
          {Math.abs(vr) > 0.01 && <Arrow from={wr} to={tipR} color={C.grad} width={3} head={9} />}
          <Label x={wl.x - s * 14 + (vl >= 0 ? -c : c) * 12} y={wl.y - c * 14 + (vl >= 0 ? s : -s) * 12 + 4} color={C.gradInk} weight={600} size={12}>
            L
          </Label>
          <Label x={wr.x + s * 14 + (vr >= 0 ? -c : c) * 12} y={wr.y + c * 14 + (vr >= 0 ? s : -s) * 12 + 4} color={C.gradInk} weight={600} size={12}>
            R
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}
