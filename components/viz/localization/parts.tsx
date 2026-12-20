"use client";

import type { SVGProps } from "react";
import { motion } from "motion/react";
import { Label, Obstacle, RobotGlyph, scaleLinear, useReadableFontSize, usePrefersReducedMotion } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";

/**
 * Drawing parts shared by the corridor visuals: a row of belief bars and the corridor itself.
 * Layout: 20 cells, 25 px each, starting 44 px in from the left of a 560-wide viewBox.
 */

export const W = 560;
export const PAD_L = 44;
export const CW = 25;
export const cellX = (i: number) => PAD_L + i * CW;
export const cellMid = (i: number) => PAD_L + (i + 0.5) * CW;

/** A nice round top for a probability axis. */
export function niceMax(b: number[], options = [0.1, 0.25, 0.5, 1]) {
  const m = Math.max(...b, 1e-9);
  return options.find((o) => m <= o + 1e-9) ?? 1;
}

export const pct = (p: number) => {
  const v = p * 100;
  return v >= 9.95 || Math.abs(v - Math.round(v)) < 0.05 ? `${v.toFixed(0)}%` : `${v.toFixed(1)}%`;
};

/** A row of probability bars with a small y axis on the left. */
export function BeliefBars({
  b,
  top,
  bottom,
  yMax,
  color = C.signal,
  title,
  titleColor = C.ink2,
  ticks = true,
  valueLabels = false,
  format = pct,
  tickFormat = (v: number) => `${Number((v * 100).toFixed(1))}%`,
}: {
  b: number[];
  top: number;
  bottom: number;
  yMax: number;
  color?: string;
  title?: string;
  titleColor?: string;
  ticks?: boolean;
  valueLabels?: boolean;
  format?: (v: number) => string;
  tickFormat?: (v: number) => string;
}) {
  const reduced = usePrefersReducedMotion();
  const [ref, fs] = useReadableFontSize<SVGGElement>(11);
  const Y = scaleLinear([0, yMax], [bottom, top]);
  const n = b.length;
  const x1 = cellX(n);
  return (
    <g ref={ref}>
      {ticks &&
        [0, yMax / 2, yMax].map((t) => (
          <g key={t}>
            <line x1={PAD_L} x2={x1} y1={Y(t)} y2={Y(t)} stroke={t === 0 ? C.lineStrong : C.line} />
            <text x={PAD_L - 6} y={Y(t) + fs * 0.36} textAnchor="end" fontSize={fs} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
              {tickFormat ? tickFormat(t) : format(t)}
            </text>
          </g>
        ))}
      {!ticks && <line x1={PAD_L} x2={x1} y1={bottom} y2={bottom} stroke={C.lineStrong} />}
      {b.map((p, i) => {
        const h = Math.max(0, bottom - Y(Math.min(p, yMax)));
        return (
          <motion.rect
            key={i}
            x={cellX(i) + 3}
            width={CW - 6}
            initial={false}
            animate={{ y: bottom - h, height: h }}
            transition={{ duration: reduced ? 0 : 0.35, ease: "easeOut" }}
            fill={color}
            rx={2}
          />
        );
      })}
      {valueLabels &&
        b.map((p, i) =>
          p >= 0.005 ? (
            <Label key={i} x={cellMid(i)} y={Math.max(top + fs, Y(Math.min(p, yMax)) - 5)} size={fs} color={C.ink2} mono>
              {`${(p * 100).toFixed(0)}%`}
            </Label>
          ) : null,
        )}
      {title && (
        <Label x={PAD_L + 4} y={top - 6} anchor="start" size={Math.max(12, fs)} color={titleColor} weight={600}>
          {title}
        </Label>
      )}
    </g>
  );
}

/**
 * The corridor seen from above: a hatched wall along the top with doors in it, a floor split into
 * cells, and (optionally) the real robot. `doorDrag` lets a visual make the doors draggable.
 */
export function CorridorStrip({
  y,
  n,
  doors,
  hatchId,
  robotCell,
  loop,
  metres = true,
  doorHandlers,
  activeDoor,
}: {
  y: number;
  n: number;
  doors: number[];
  hatchId: string;
  robotCell?: number | null;
  loop?: boolean;
  metres?: boolean;
  doorHandlers?: (i: number) => SVGProps<SVGGElement>;
  activeDoor?: number | null;
}) {
  const [ref, fs] = useReadableFontSize<SVGGElement>(11);
  const x0 = cellX(0);
  const x1 = cellX(n);
  const wallH = 12;
  const floorH = 34;
  const fy = y + wallH;
  return (
    <g ref={ref}>
      {/* floor and cells */}
      <rect x={x0} y={fy} width={x1 - x0} height={floorH} fill={C.surface2} />
      {Array.from({ length: n + 1 }, (_, i) => (
        <line key={i} x1={cellX(i)} x2={cellX(i)} y1={fy} y2={fy + floorH} stroke={C.line} />
      ))}
      {/* walls: top (with doors) and bottom */}
      <Obstacle x={x0} y={y} width={x1 - x0} height={wallH} hatchId={hatchId} />
      <Obstacle x={x0} y={fy + floorH} width={x1 - x0} height={7} hatchId={hatchId} />
      {doors.map((d, k) => {
        // Drawn like a door on a floor plan: a gap in the wall, the open leaf and its swing.
        const hx = cellX(d) + 2.5;
        const leaf = CW - 5;
        const on = activeDoor === k;
        return (
          <g key={k} {...(doorHandlers ? doorHandlers(k) : {})}>
            {doorHandlers && <rect x={cellX(d) - 4} y={y - leaf - 4} width={CW + 8} height={leaf + 4 + wallH + floorH} fill="transparent" />}
            <rect x={cellX(d) + 1} y={y - 0.75} width={CW - 2} height={wallH + 1.5} fill={on ? mix(C.a, 0.3) : C.surface2} />
            <line x1={cellX(d) + 1} x2={cellX(d) + 1} y1={y} y2={y + wallH} stroke={C.ink2} strokeWidth={1.5} />
            <line x1={cellX(d) + CW - 1} x2={cellX(d) + CW - 1} y1={y} y2={y + wallH} stroke={C.ink2} strokeWidth={1.5} />
            <path d={`M${hx + leaf} ${y} A${leaf} ${leaf} 0 0 0 ${hx} ${y - leaf}`} fill="none" stroke={C.a} strokeWidth={1.2} strokeDasharray="2 2" />
            <line x1={hx} x2={hx} y1={y} y2={y - leaf} stroke={C.a} strokeWidth={on ? 3.5 : 2.6} strokeLinecap="round" />
            {doorHandlers && (
              <path
                d={`M${cellMid(d) - 4} ${fy + floorH / 2 - 4} l-4 4 l4 4 M${cellMid(d) + 4} ${fy + floorH / 2 - 4} l4 4 l-4 4`}
                fill="none"
                stroke={C.a}
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </g>
        );
      })}
      {robotCell != null && <RobotGlyph x={cellMid(robotCell)} y={fy + floorH / 2} theta={0} r={9} />}
      {loop && (
        <>
          {/* the ends join: a return path under the corridor */}
          <path
            d={`M${x1} ${fy + floorH / 2} h5 q7 0 7 7 V${fy + floorH + 7 + 2.4 * fs} q0 7 -7 7 H${x0 - 5} q-7 0 -7 -7 V${fy + floorH / 2 + 7} q0 -7 7 -7 h-1`}
            fill="none"
            stroke={C.ink3}
            strokeWidth={1.3}
            strokeDasharray="4 3"
          />
          <path d={`M${x0 + 1} ${fy + floorH / 2} l-7 -4 v8 Z`} fill={C.ink3} />
          <Label x={(x0 + x1) / 2} y={fy + floorH + 11 + 2.4 * fs} size={fs} color={C.ink3}>
            the ends join: the corridor is a loop
          </Label>
        </>
      )}
      {metres &&
        [0, 5, 10, 15, 20]
          .filter((m) => m <= n)
          .map((m) => (
            <text
              key={m}
              x={cellX(m)}
              y={fy + floorH + 9 + fs}
              textAnchor={m === 0 ? "start" : m === n ? "end" : "middle"}
              fontSize={fs}
              fill={C.ink3}
              fontFamily="var(--font-geist-mono), monospace"
            >
              {m} m
            </text>
          ))}
    </g>
  );
}

/** Height the corridor strip needs below its y (walls, floor and metre labels), plus the loop line. */
export const STRIP_H = 12 + 34 + 7 + 26;
export const LOOP_H = 22;
