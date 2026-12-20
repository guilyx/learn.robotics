"use client";

import {
  Axes,
  Label,
  scaleLinear,
  useSvgIds,
  useReadableFontSize,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { tracePath, type StepMetrics } from "./cart";
import { ClipRect } from "./parts";

/**
 * A step response with the four numbers that describe it drawn on top:
 * rise time, overshoot, settling time and steady-state error.
 */

export type Marker = "rise" | "overshoot" | "settling" | "sse";

export const STEP_W = 560;
export const STEP_H = 342;
const PX = { x0: 66, x1: 540, y0: 282, y1: 18 };

export function StepPlot({
  t,
  x,
  m,
  target = 1,
  tMax = 6,
  yMax = 1.6,
  show = ["rise", "overshoot", "settling", "sse"],
  dim = [],
  label,
}: {
  t: number[];
  x: number[];
  m: StepMetrics;
  target?: number;
  tMax?: number;
  yMax?: number;
  show?: Marker[];
  /** markers drawn faintly */
  dim?: Marker[];
  label: string;
}) {
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 16);
  const clip = `${ids.hatch}-step`;
  const X = scaleLinear([0, tMax], [PX.x0, PX.x1]);
  const Y = scaleLinear([0, yMax], [PX.y0, PX.y1]);
  const has = (k: Marker) => show.includes(k);
  const op = (k: Marker) => (dim.includes(k) ? 0.22 : 1);
  const band = 0.02 * Math.abs(m.final);
  const n = t.findIndex((v) => v > tMax + 1e-9);
  const upTo = n < 0 ? t.length : n;
  const inView = (v: number | null) => v !== null && v <= tMax;
  // keep the overshoot label clear of the settling line
  const crowded =
    has("settling") &&
    m.settling !== null &&
    X(m.settling) > X(m.peakT) &&
    X(m.settling) - X(m.peakT) < 120;

  return (
    <svg
      viewBox={`0 0 ${STEP_W} ${STEP_H}`}
      className="w-full select-none"
      role="img"
      aria-label={label}
    >
      <g ref={fsRef} />
      <ClipRect id={clip} x0={PX.x0} x1={PX.x1} y0={PX.y0} y1={PX.y1} />
      <Axes
        x={X}
        y={Y}
        xTicks={[0, 1, 2, 3, 4, 5, 6].filter((v) => v <= tMax)}
        yTicks={[0, 0.5, 1, 1.5].filter((v) => v <= yMax)}
        xLabel="Time (s)"
        yLabel="Position (m)"
      />

      {/* settling band, behind everything */}
      {has("settling") && (
        <g opacity={op("settling")} clipPath={`url(#${clip})`}>
          <rect
            x={PX.x0}
            y={Y(m.final + band)}
            width={PX.x1 - PX.x0}
            height={Y(m.final - band) - Y(m.final + band)}
            fill={mix(C.violet, 0.14)}
          />
        </g>
      )}

      <g clipPath={`url(#${clip})`}>
        <line
          x1={PX.x0}
          x2={PX.x1}
          y1={Y(target)}
          y2={Y(target)}
          stroke={C.a}
          strokeWidth={1.6}
          strokeDasharray="5 4"
        />
        <path
          d={tracePath(t, x, X, Y, 2, upTo)}
          fill="none"
          stroke={C.ink}
          strokeWidth={2.4}
        />
      </g>

      {/* rise time */}
      {has("rise") && m.t10 !== null && m.t90 !== null && inView(m.t90) && (
        <g opacity={op("rise")}>
          {[
            [m.t10, 0.1],
            [m.t90, 0.9],
          ].map(([tt, f]) => (
            <g key={f}>
              <line
                x1={X(tt)}
                x2={X(tt)}
                y1={Y(f * m.final)}
                y2={PX.y0 - 14}
                stroke={C.ink2}
                strokeDasharray="2 3"
              />
              <circle
                cx={X(tt)}
                cy={Y(f * m.final)}
                r={3.8}
                fill={C.ink2}
                stroke={C.surface}
                strokeWidth={1.2}
              />
            </g>
          ))}
          <line
            x1={X(m.t10)}
            x2={X(m.t90)}
            y1={PX.y0 - 14}
            y2={PX.y0 - 14}
            stroke={C.ink2}
            strokeWidth={2}
          />
          <Label
            x={X(m.t90) + 6}
            y={PX.y0 - 10}
            anchor="start"
            color={C.ink2}
            size={fs}
            weight={600}
          >
            {`rise ${m.rise!.toFixed(2)} s`}
          </Label>
        </g>
      )}

      {/* overshoot */}
      {has("overshoot") && m.overshoot > 0.005 && inView(m.peakT) && (
        <g opacity={op("overshoot")}>
          <line
            x1={X(m.peakT)}
            x2={X(m.peakT)}
            y1={Y(m.final)}
            y2={Y(m.peak)}
            stroke={C.b}
            strokeWidth={2.4}
          />
          <line
            x1={X(m.peakT) - 6}
            x2={X(m.peakT) + 6}
            y1={Y(m.peak)}
            y2={Y(m.peak)}
            stroke={C.b}
            strokeWidth={2}
          />
          <Label
            x={crowded ? X(m.peakT) - 9 : X(m.peakT) + 9}
            y={Y(m.peak) - 4}
            anchor={crowded ? "end" : "start"}
            color={C.b}
            size={fs}
            weight={600}
          >
            {`overshoot ${(m.overshoot * 100).toFixed(0)}%`}
          </Label>
        </g>
      )}

      {/* settling time */}
      {has("settling") && (
        <g opacity={op("settling")}>
          {m.settling !== null && inView(m.settling) ? (
            <>
              <line
                x1={X(m.settling)}
                x2={X(m.settling)}
                y1={PX.y1 + 22}
                y2={PX.y0}
                stroke={C.violet}
                strokeWidth={1.8}
                strokeDasharray="5 4"
              />
              <Label
                x={X(m.settling) + 6}
                y={PX.y1 + 34}
                anchor="start"
                color={C.violet}
                size={fs}
                weight={600}
              >
                {`settled after ${m.settling.toFixed(2)} s`}
              </Label>
            </>
          ) : (
            <Label
              x={PX.x1 - 4}
              y={PX.y1 + 34}
              anchor="end"
              color={C.violet}
              size={fs}
              weight={600}
            >
              {m.settling === null
                ? "never settles"
                : `settles after ${m.settling.toFixed(1)} s`}
            </Label>
          )}
        </g>
      )}

      {/* steady-state error */}
      {has("sse") && (
        <g opacity={op("sse")}>
          {Math.abs(m.sse) > 0.004 ? (
            <>
              <line
                x1={PX.x1 - 8}
                x2={PX.x1 - 8}
                y1={Y(target)}
                y2={Y(m.final)}
                stroke={C.b}
                strokeWidth={2.4}
              />
              <line
                x1={PX.x1 - 14}
                x2={PX.x1 - 2}
                y1={Y(m.final)}
                y2={Y(m.final)}
                stroke={C.b}
                strokeWidth={2}
              />
              <Label
                x={PX.x1 - 16}
                y={
                  Math.abs(Y(m.final) - Y(target)) < 26
                    ? Math.min(Y(target), Y(m.final)) - 8
                    : (Y(target) + Y(m.final)) / 2 + 4
                }
                anchor="end"
                color={C.b}
                size={fs}
                weight={600}
              >
                {`error ${(Math.abs(m.sse) * 100).toFixed(1)} cm`}
              </Label>
            </>
          ) : (
            <Label
              x={PX.x1 - 4}
              y={Y(target) + 18}
              anchor="end"
              color={C.b}
              size={fs}
              weight={600}
            >
              {`error ${(Math.abs(m.sse) * 100).toFixed(1)} cm`}
            </Label>
          )}
        </g>
      )}
    </svg>
  );
}
