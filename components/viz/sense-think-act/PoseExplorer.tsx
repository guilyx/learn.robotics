"use client";

import { useRef, useState } from "react";
import {
  Axes,
  FrameAxes,
  Label,
  Readout,
  RobotGlyph,
  Segmented,
  VizFrame,
  clamp,
  scaleLinear,
  useSvgDrag,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { deg, wrapAngle } from "@/lib/sim";

/**
 * A robot's pose: x, y and heading θ. Drag the robot to move it, drag the orange handle to turn it.
 */

const W = 560;
const M = { l: 48, r: 16, t: 16, b: 40 };
const PX = 62; // pixels per metre, same on both axes
const FW = 7.8; // floor size in metres
const FH = 4.8;
const H = M.t + FH * PX + M.b;
const X = scaleLinear([0, FW], [M.l, M.l + FW * PX]);
const Y = scaleLinear([0, FH], [M.t + FH * PX, M.t]);
const R = 16; // robot radius in px
const HANDLE = R + 26;

export function PoseExplorer({ x0 = 3.2, y0 = 1.8, theta0 = 40 }: { x0?: number; y0?: number; theta0?: number }) {
  const [pose, setPose] = useState({ x: Number(x0), y: Number(y0), theta: (Number(theta0) * Math.PI) / 180 });
  const [unit, setUnit] = useState<"deg" | "rad">("deg");
  const svg = useRef<SVGSVGElement>(null);

  const body = useSvgDrag(svg, (p) =>
    setPose((s) => ({ ...s, x: clamp(X.invert(p.x), 0.3, FW - 0.3), y: clamp(Y.invert(p.y), 0.3, FH - 0.3) })),
  );
  const handle = useSvgDrag(svg, (p) =>
    setPose((s) => ({ ...s, theta: Math.atan2(-(p.y - Y(s.y)), p.x - X(s.x)) })),
  );

  const cx = X(pose.x);
  const cy = Y(pose.y);
  const th = wrapAngle(pose.theta);
  const hx = cx + Math.cos(th) * HANDLE;
  const hy = cy - Math.sin(th) * HANDLE;
  const angleText = unit === "deg" ? `${deg(th).toFixed(0)}°` : `${th.toFixed(2)} rad`;

  // arc from +x to the heading
  const ar = 34;
  const large = Math.abs(th) > Math.PI ? 1 : 0;
  const sweep = th >= 0 ? 0 : 1;
  const arc = `M${cx + ar} ${cy} A${ar} ${ar} 0 ${large} ${sweep} ${cx + Math.cos(th) * ar} ${cy - Math.sin(th) * ar}`;
  const mid = th / 2;

  return (
    <VizFrame
      title="A robot's pose"
      hint="Drag the robot · drag the orange handle to turn"
      readouts={
        <>
          <Readout label="x" value={`${pose.x.toFixed(2)} m`} color={C.axisX} />
          <Readout label="y" value={`${pose.y.toFixed(2)} m`} color={C.axisY} />
          <Readout label="θ (heading)" value={angleText} color={C.signal} big />
        </>
      }
      controls={
        <Segmented
          label="Angle units"
          options={[
            { value: "deg", label: "Degrees" },
            { value: "rad", label: "Radians" },
          ]}
          value={unit}
          onChange={setUnit}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot on a floor with its x, y and heading">
        <Axes x={X} y={Y} xTicks={[0, 1, 2, 3, 4, 5, 6, 7]} yTicks={[0, 1, 2, 3, 4]} xLabel="x (m)" />
        <FrameAxes x={X(0)} y={Y(0)} length={44} label="" />
        <Label x={X(0) + 10} y={Y(0) - 52} anchor="start" color={C.ink3} size={11}>
          world frame
        </Label>

        {/* projections onto the axes */}
        <line x1={cx} y1={cy} x2={cx} y2={Y(0)} stroke={C.axisX} strokeDasharray="3 4" />
        <line x1={cx} y1={cy} x2={X(0)} y2={cy} stroke={C.axisY} strokeDasharray="3 4" />
        <Label x={cx} y={Y(0) - 8} color={C.axisX} weight={600} mono>
          {`x = ${pose.x.toFixed(1)}`}
        </Label>
        <Label x={X(0) + 8} y={cy - 6} anchor="start" color={C.axisY} weight={600} mono>
          {`y = ${pose.y.toFixed(1)}`}
        </Label>

        {/* heading angle */}
        <line x1={cx} y1={cy} x2={cx + ar + 22} y2={cy} stroke={C.ink3} strokeDasharray="2 3" />
        <path d={arc} fill="none" stroke={C.signal} strokeWidth={1.8} />
        <Label x={cx + Math.cos(mid) * (ar + 16)} y={cy - Math.sin(mid) * (ar + 16) + 4} color={C.signal} weight={600} size={12}>
          θ
        </Label>

        <g {...body.handlers}>
          <circle cx={cx} cy={cy} r={R + 8} fill="transparent" />
          <RobotGlyph x={cx} y={cy} theta={th} r={R} />
        </g>
        <line x1={cx + Math.cos(th) * R} y1={cy - Math.sin(th) * R} x2={hx} y2={hy} stroke={C.signal} strokeWidth={1.5} strokeDasharray="2 3" />
        <g {...handle.handlers}>
          <circle cx={hx} cy={hy} r={16} fill="transparent" />
          <circle cx={hx} cy={hy} r={handle.dragging ? 8 : 6.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </g>
      </svg>
    </VizFrame>
  );
}
