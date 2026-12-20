"use client";

import { HatchDefs, Label, Obstacle, RobotGlyph, scaleLinear, useReadableFontSize, useSvgIds } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { LANDMARKS, ROOM_H, ROOM_W, type PF } from "./particles";

/**
 * The 10 m × 6 m room with its three landmarks, the real robot, the particle cloud and
 * (optionally) the measured ranges. Same pixels per metre on x and y.
 */

export const RW = 560;
const PX = 52;
const OX = 20;
const OY = 16;
export const RH = OY + ROOM_H * PX + 16;
export const RX = scaleLinear([0, ROOM_W], [OX, OX + ROOM_W * PX]);
export const RY = scaleLinear([0, ROOM_H], [OY + ROOM_H * PX, OY]);

export function RoomView({
  pf,
  rings,
  beams,
  showEstimate,
  label,
}: {
  pf: PF;
  /** Draw each measured range as a circle round its landmark. */
  rings?: boolean;
  /** Draw lines from the real robot to the landmarks. */
  beams?: boolean;
  showEstimate?: boolean;
  label?: string;
}) {
  const ids = useSvgIds();
  const [ref, fs] = useReadableFontSize<SVGGElement>(13);
  const s = pf.state;
  const N = s.particles.length;
  const sw = s.particles.reduce((a, p) => a + p.w, 0) || 1;
  const base = N > 1000 ? 1.6 : N > 300 ? 2.0 : 2.6;

  // All particles as two paths (dots and heading ticks): thousands of guesses stay cheap to draw.
  let dots = "";
  let ticks = "";
  for (const p of s.particles) {
    const x = RX(p.x);
    const y = RY(p.y);
    const r = Math.min(7.5, Math.max(0.8, base * Math.sqrt((p.w / sw) * N)));
    dots += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`;
    const L = r + 3.5;
    ticks += `M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(p.theta) * L).toFixed(1)} ${(-Math.sin(p.theta) * L).toFixed(1)}`;
  }

  const { est, spread } = pf.estimate();
  const wall = 8;

  return (
    <>
      <HatchDefs id={ids.hatch} />
      {/* floor grid, 1 m */}
      {Array.from({ length: ROOM_W - 1 }, (_, i) => (
        <line key={`gx${i}`} x1={RX(i + 1)} x2={RX(i + 1)} y1={RY(0)} y2={RY(ROOM_H)} stroke={C.line} />
      ))}
      {Array.from({ length: ROOM_H - 1 }, (_, i) => (
        <line key={`gy${i}`} y1={RY(i + 1)} y2={RY(i + 1)} x1={RX(0)} x2={RX(ROOM_W)} stroke={C.line} />
      ))}
      {/* walls */}
      <Obstacle x={RX(0) - wall} y={RY(ROOM_H) - wall} width={RX(ROOM_W) - RX(0) + 2 * wall} height={wall} hatchId={ids.hatch} />
      <Obstacle x={RX(0) - wall} y={RY(0)} width={RX(ROOM_W) - RX(0) + 2 * wall} height={wall} hatchId={ids.hatch} />
      <Obstacle x={RX(0) - wall} y={RY(ROOM_H)} width={wall} height={RY(0) - RY(ROOM_H)} hatchId={ids.hatch} />
      <Obstacle x={RX(ROOM_W)} y={RY(ROOM_H)} width={wall} height={RY(0) - RY(ROOM_H)} hatchId={ids.hatch} />

      {/* measured ranges, clipped to the room */}
      <clipPath id={`${ids.hatch}-room`}>
        <rect x={RX(0)} y={RY(ROOM_H)} width={RX(ROOM_W) - RX(0)} height={RY(0) - RY(ROOM_H)} />
      </clipPath>
      {rings && s.z && (
        <g clipPath={`url(#${ids.hatch}-room)`}>
          {LANDMARKS.map((l, j) => (
            <circle key={l.name} cx={RX(l.x)} cy={RY(l.y)} r={s.z![j] * PX} fill="none" stroke={C.a} strokeWidth={1.6} strokeDasharray="5 4" opacity={0.85} />
          ))}
        </g>
      )}
      {beams &&
        LANDMARKS.map((l) => (
          <line key={l.name} x1={RX(s.truth.x)} y1={RY(s.truth.y)} x2={RX(l.x)} y2={RY(l.y)} stroke={C.a} strokeWidth={1.2} opacity={0.55} />
        ))}

      {/* the guesses */}
      <path d={ticks} stroke={C.signal} strokeWidth={1.1} strokeLinecap="round" opacity={0.75} />
      <path d={dots} fill={mix(C.signal, 0.8)} stroke={C.surface} strokeWidth={0.5} />

      {/* landmarks */}
      {LANDMARKS.map((l, i) => (
        <g key={l.name} ref={i === 0 ? ref : undefined}>
          <rect x={RX(l.x) - 7} y={RY(l.y) - 7} width={14} height={14} transform={`rotate(45 ${RX(l.x)} ${RY(l.y)})`} fill={C.a} stroke={C.surface} strokeWidth={1.5} />
          <Label x={RX(l.x) + (l.x > ROOM_W / 2 ? -14 : 14)} y={RY(l.y) + 5} anchor={l.x > ROOM_W / 2 ? "end" : "start"} color={C.a} weight={700} size={fs}>
            {l.name}
          </Label>
        </g>
      ))}

      <RobotGlyph x={RX(s.truth.x)} y={RY(s.truth.y)} theta={s.truth.theta} r={10} />
      {showEstimate && spread < 0.6 && <RobotGlyph x={RX(est.x)} y={RY(est.y)} theta={est.theta} r={10} variant="estimate" />}
      {label && (
        <Label x={RX(0) + 8} y={RY(ROOM_H) + 18} anchor="start" color={C.ink3} size={12}>
          {label}
        </Label>
      )}
    </>
  );
}
