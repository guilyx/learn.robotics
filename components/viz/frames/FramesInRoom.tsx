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
import { toRobot, wrapAngle } from "@/lib/sim";
import { fmt, fmtP, inWords } from "./maths";

/**
 * One cup, two frames. The cup's world coordinates never change; its coordinates in the
 * robot's frame change every time the robot moves or turns.
 */

const W = 560;
const M = { l: 40, r: 24, t: 24, b: 36 };
const PX = 62; // pixels per metre on both axes
const FW = 8;
const FH = 4.5;
const H = M.t + FH * PX + M.b;
const X = scaleLinear([0, FW], [M.l, M.l + FW * PX]);
const Y = scaleLinear([0, FH], [M.t + FH * PX, M.t]);
const R = 15;
const HANDLE = 74;
const CUP = { x: 5.6, y: 3.2 };

function Cup({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path d={`M${x + 6} ${y - 4} a4.5 4.5 0 1 1 0 8`} fill="none" stroke={C.a} strokeWidth={2.4} />
      <circle cx={x} cy={y} r={8} fill={C.a} stroke={C.surface} strokeWidth={2} />
    </g>
  );
}

export function FramesInRoom({ x0 = 2.0, y0 = 1.2, theta0 = 10 }: { x0?: number; y0?: number; theta0?: number }) {
  const [pose, setPose] = useState({ x: Number(x0), y: Number(y0), theta: (Number(theta0) * Math.PI) / 180 });
  const [frame, setFrame] = useState<"robot" | "world">("robot");
  const svg = useRef<SVGSVGElement>(null);

  const body = useSvgDrag(svg, (p) =>
    setPose((s) => ({ ...s, x: clamp(X.invert(p.x), 0.5, FW - 0.5), y: clamp(Y.invert(p.y), 0.5, FH - 0.5) })),
  );
  const handle = useSvgDrag(svg, (p) => setPose((s) => ({ ...s, theta: Math.atan2(-(p.y - Y(s.y)), p.x - X(s.x)) })));

  const th = wrapAngle(pose.theta);
  const cx = X(pose.x);
  const cy = Y(pose.y);
  const local = toRobot({ ...pose, theta: th }, CUP);
  const c = Math.cos(th);
  const s = Math.sin(th);
  const hx = cx + c * HANDLE;
  const hy = cy - s * HANDLE;

  // Robot-frame measuring path: along the robot's x axis, then along its y axis.
  const elbow = { x: pose.x + c * local.x, y: pose.y + s * local.x };
  // Labels sit beside each leg, pushed away from the other leg.
  const xMid = { x: (pose.x + elbow.x) / 2, y: (pose.y + elbow.y) / 2 };
  const yMid = { x: (elbow.x + CUP.x) / 2, y: (elbow.y + CUP.y) / 2 };
  const sideY = local.y >= 0 ? -1 : 1; // put the x label on the side away from the cup
  const sideX = local.x >= 0 ? 1 : -1;

  return (
    <VizFrame
      title="One cup, two frames"
      hint="Drag the robot · drag the orange handle to turn"
      readouts={
        <>
          <Readout label="cup, world frame" value={`${fmtP(CUP, 1)} m`} />
          <Readout label="cup, robot frame" value={`${fmtP(local)} m`} color={C.signal} big />
          <Readout label="for the robot" value={inWords(local)} color={C.ink2} />
        </>
      }
      controls={
        <Segmented
          label="Measure the cup in the"
          options={[
            { value: "robot", label: "Robot frame" },
            { value: "world", label: "World frame" },
          ]}
          value={frame}
          onChange={setFrame}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot in a room with a cup. The cup's position is shown in the world frame and in the robot's frame.">
        <Axes x={X} y={Y} xTicks={[0, 1, 2, 3, 4, 5, 6, 7, 8]} yTicks={[0, 1, 2, 3, 4]} xLabel="world x (m)" />
        <FrameAxes x={X(0)} y={Y(0)} length={46} label="" width={2.6} />
        <Label x={X(0) + 12} y={Y(0) - 56} anchor="start" color={C.ink3} size={12}>
          world frame
        </Label>

        {frame === "world" ? (
          <g>
            <line x1={X(0)} y1={Y(0) - 1} x2={X(CUP.x)} y2={Y(0) - 1} stroke={C.axisX} strokeWidth={2} strokeDasharray="5 4" />
            <line x1={X(CUP.x)} y1={Y(0)} x2={X(CUP.x)} y2={Y(CUP.y)} stroke={C.axisY} strokeWidth={2} strokeDasharray="5 4" />
            <Label x={X(CUP.x / 2) + 20} y={Y(0) - 8} color={C.axisX} weight={600} mono>
              {`x = ${fmt(CUP.x, 1)}`}
            </Label>
            <Label x={X(CUP.x) + 8} y={Y(CUP.y / 2)} anchor="start" color={C.axisY} weight={600} mono>
              {`y = ${fmt(CUP.y, 1)}`}
            </Label>
          </g>
        ) : (
          <g>
            <line x1={cx} y1={cy} x2={X(elbow.x)} y2={Y(elbow.y)} stroke={C.axisX} strokeWidth={2} strokeDasharray="5 4" />
            <line x1={X(elbow.x)} y1={Y(elbow.y)} x2={X(CUP.x)} y2={Y(CUP.y)} stroke={C.axisY} strokeWidth={2} strokeDasharray="5 4" />
            {Math.abs(local.x) > 0.35 && (
              <Label x={X(xMid.x) - s * 22 * sideY} y={Y(xMid.y) - c * 22 * sideY + 4} color={C.axisX} weight={600} mono>
                {`x = ${fmt(local.x, 1)}`}
              </Label>
            )}
            {Math.abs(local.y) > 0.35 && (
              <Label x={X(yMid.x) - c * 30 * -sideX} y={Y(yMid.y) + s * 30 * -sideX + 4} color={C.axisY} weight={600} mono>
                {`y = ${fmt(local.y, 1)}`}
              </Label>
            )}
          </g>
        )}

        <Cup x={X(CUP.x)} y={Y(CUP.y)} />
        <Label x={X(CUP.x) + 2} y={Y(CUP.y) - 16} color={C.a} weight={600}>
          cup
        </Label>

        <g {...body.handlers}>
          <circle cx={cx} cy={cy} r={R + 10} fill="transparent" />
          <RobotGlyph x={cx} y={cy} theta={th} r={R} />
        </g>
        <FrameAxes x={cx} y={cy} theta={th} length={52} label="" />
        <g {...handle.handlers}>
          <circle cx={hx} cy={hy} r={16} fill="transparent" />
          <circle cx={hx} cy={hy} r={handle.dragging ? 8 : 6.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </g>
      </svg>
    </VizFrame>
  );
}
