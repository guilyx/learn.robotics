"use client";

import { useMemo, useRef, useState } from "react";
import {
  Axes,
  FrameAxes,
  HatchDefs,
  Legend,
  Obstacle,
  Readout,
  RobotGlyph,
  Segmented,
  Slider,
  VizFrame,
  clamp,
  scaleLinear,
  useSvgDrag,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { deg, inRect } from "@/lib/sim";
import { FURNITURE, ROOM, beamEnd, scan } from "./world";

/**
 * A 360° lidar in a room. Drag the robot, turn it, change the angle between beams, the noise and
 * the max range. Beside the room: the same scan as the sensor reports it (range against angle), or
 * turned into x, y points in the robot's own frame.
 */

const W = 560;
const PX = 66;
const M = 16;
const H = 5 * PX + 2 * M;
const X = scaleLinear([0, 8], [M, M + 8 * PX]);
const Y = scaleLinear([0, 5], [M + 5 * PX, M]);
const R = 12;
const HANDLE = R + 24;

const PW = 300;
const PH = 290;
const ANG = scaleLinear([-180, 180], [60, PW - 14]);
const RNG = scaleLinear([0, 10], [PH - 40, 14]);
const FR = 7.5; // robot-frame plot half-width in metres
const FX = scaleLinear([-FR, FR], [60, 290]); // same pixels per metre on both axes
const FY = scaleLinear([-FR, FR], [250, 20]);

export function LidarScan() {
  const [pose, setPose] = useState({ x: 2.8, y: 2.2, theta: 0.5 });
  const [res, setRes] = useState(5);
  const [noise, setNoise] = useState(0.02);
  const [maxRange, setMaxRange] = useState(6);
  const [view, setView] = useState<"raw" | "frame">("raw");
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();

  const free = (x: number, y: number) =>
    inRect({ x, y }, { x0: 0.25, y0: 0.25, x1: 7.75, y1: 4.75 }) && !FURNITURE.some((f) => inRect({ x, y }, f, 0.22));

  const body = useSvgDrag(svg, (p) => {
    const x = clamp(X.invert(p.x), 0.25, 7.75);
    const y = clamp(Y.invert(p.y), 0.25, 4.75);
    if (free(x, y)) setPose((s) => ({ ...s, x, y }));
  });
  const handle = useSvgDrag(svg, (p) => setPose((s) => ({ ...s, theta: Math.atan2(-(p.y - Y(s.y)), p.x - X(s.x)) })));

  const n = Math.round(360 / res);
  const beams = useMemo(() => scan(pose, { n, maxRange, noise, seed: 3 }), [pose, n, maxRange, noise]);
  const hits = beams.filter((b) => b.hit).length;

  const cx = X(pose.x);
  const cy = Y(pose.y);
  const hx = cx + Math.cos(pose.theta) * HANDLE;
  const hy = cy - Math.sin(pose.theta) * HANDLE;

  return (
    <VizFrame
      title="One sweep of a lidar"
      hint="Drag the robot · turn it with the orange handle"
      readouts={
        <>
          <Readout label="beams" value={n} />
          <Readout label="echoes" value={hits} color={C.a} />
          <Readout label="no echo" value={n - hits} color={n - hits ? C.b : C.ink3} />
        </>
      }
      controls={
        <>
          <Segmented
            label="Angle between beams"
            options={[1, 2, 5, 10, 20].map((v) => ({ value: v, label: `${v}°` }))}
            value={res}
            onChange={setRes}
          />
          <Segmented
            label="Plot the scan as"
            options={[
              { value: "raw", label: "Range vs angle" },
              { value: "frame", label: "x, y (robot frame)" },
            ]}
            value={view}
            onChange={setView}
          />
          <Slider label="Range noise" value={noise} min={0} max={0.15} step={0.01} onChange={setNoise} format={(v) => `${Math.round(v * 100)} cm`} color={C.a} />
          <Slider label="Max range" value={maxRange} min={1} max={10} step={0.5} onChange={setMaxRange} format={(v) => `${v.toFixed(1)} m`} color={C.a} />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: "a beam and its echo" },
            { color: C.b, label: "no echo within max range" },
            { color: C.signal, label: "turn handle" },
          ]}
        />
      }
    >
      <div className="grid items-center gap-2 px-2 pt-2 sm:grid-cols-[3fr_2fr]">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot in a room sweeping lidar beams">
          <HatchDefs id={ids.hatch} />
          <defs>
            <clipPath id={`room-${ids.hatch}`}>
              <rect {...worldRect(ROOM, X, Y)} />
            </clipPath>
          </defs>
          <rect {...worldRect(ROOM, X, Y)} fill="none" stroke={C.ink2} strokeWidth={3} />
          {FURNITURE.map((f, i) => (
            <Obstacle key={i} {...worldRect(f, X, Y)} hatchId={ids.hatch} />
          ))}
          <g clipPath={`url(#room-${ids.hatch})`}>
            <circle cx={cx} cy={cy} r={maxRange * PX} fill="none" stroke={C.a} strokeOpacity={0.35} strokeDasharray="2 5" />
            {beams.map((b, i) => {
              const e = beamEnd(pose, b);
              return (
                <line
                  key={i}
                  x1={cx}
                  y1={cy}
                  x2={X(e.x)}
                  y2={Y(e.y)}
                  stroke={b.hit ? C.a : C.b}
                  strokeOpacity={b.hit ? (n > 100 ? 0.18 : 0.35) : 0.5}
                  strokeWidth={1}
                  strokeDasharray={b.hit ? undefined : "3 4"}
                />
              );
            })}
            {beams.map((b, i) => {
              if (!b.hit) return null;
              const e = beamEnd(pose, b);
              return <circle key={i} cx={X(e.x)} cy={Y(e.y)} r={n > 100 ? 2 : 3} fill={C.a} />;
            })}
          </g>
          <g {...body.handlers}>
            <circle cx={cx} cy={cy} r={R + 10} fill="transparent" />
            <RobotGlyph x={cx} y={cy} theta={pose.theta} r={R} />
          </g>
          <line x1={cx + Math.cos(pose.theta) * R} y1={cy - Math.sin(pose.theta) * R} x2={hx} y2={hy} stroke={C.signal} strokeWidth={1.5} strokeDasharray="2 3" />
          <g {...handle.handlers}>
            <circle cx={hx} cy={hy} r={16} fill="transparent" />
            <circle cx={hx} cy={hy} r={handle.dragging ? 8 : 6.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
          </g>
        </svg>

        <svg viewBox={`0 0 ${PW} ${PH}`} className="w-full select-none" role="img" aria-label={view === "raw" ? "The scan as range against angle" : "The scan as points in the robot's frame"}>
          {view === "raw" ? (
            <>
              <Axes
                x={ANG}
                y={RNG}
                xTicks={[-180, -90, 0, 90, 180]}
                yTicks={[0, 2, 4, 6, 8, 10]}
                xLabel="beam angle (°)"
                yLabel="range (m)"
              />
              <line x1={ANG(-180)} x2={ANG(180)} y1={RNG(maxRange)} y2={RNG(maxRange)} stroke={C.b} strokeDasharray="4 4" strokeOpacity={0.7} />
              {beams.map((b, i) => (
                <circle
                  key={i}
                  cx={ANG(deg(b.angle))}
                  cy={RNG(b.range)}
                  r={n > 100 ? 1.8 : 2.8}
                  fill={b.hit ? C.a : C.surface}
                  stroke={b.hit ? "none" : C.b}
                  strokeWidth={1.2}
                />
              ))}
            </>
          ) : (
            <>
              <Axes x={FX} y={FY} xTicks={[-6, -3, 0, 3, 6]} yTicks={[-6, -3, 0, 3, 6]} xLabel="x, ahead (m)" yLabel="y, left (m)" />
              {beams.map((b, i) =>
                b.hit ? (
                  <circle
                    key={i}
                    cx={FX(b.range * Math.cos(b.angle))}
                    cy={FY(b.range * Math.sin(b.angle))}
                    r={n > 100 ? 1.8 : 2.8}
                    fill={C.a}
                  />
                ) : null,
              )}
              <FrameAxes x={FX(0)} y={FY(0)} length={26} />
            </>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
