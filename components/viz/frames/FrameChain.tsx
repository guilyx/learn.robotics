"use client";

import { useRef, useState } from "react";
import {
  FrameAxes,
  Label,
  Readout,
  RobotGlyph,
  Segmented,
  Slider,
  VizFrame,
  clamp,
  scaleLinear,
  useSvgDrag,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import type { Vec } from "@/lib/sim";
import { apply, fmtP, inv, makeT, mul, type M3 } from "./maths";

/**
 * World → robot → lidar. Move the robot, change how the lidar is mounted, drag the point the
 * lidar sees, and read the same point in all three frames.
 */

const W = 560;
const PX = 95;
const FW = 5.2;
const FH = 3.2;
const ML = (W - FW * PX) / 2;
const MT = 22;
const H = Math.round(MT * 2 + FH * PX);
const X = scaleLinear([0, FW], [ML, ML + FW * PX]);
const Y = scaleLinear([0, FH], [MT + FH * PX, MT]);
const R = 21;
const HANDLE = 68;

type Frame = "lidar" | "robot" | "world";

/** Dashed "x along, then y along" path for point p measured in frame T (world from frame). */
function Recipe({ T, local }: { T: M3; local: Vec }) {
  const o = apply(T, { x: 0, y: 0 });
  const e = apply(T, { x: local.x, y: 0 });
  const p = apply(T, local);
  return (
    <g>
      <line x1={X(o.x)} y1={Y(o.y)} x2={X(e.x)} y2={Y(e.y)} stroke={C.axisX} strokeWidth={2} strokeDasharray="5 4" />
      <line x1={X(e.x)} y1={Y(e.y)} x2={X(p.x)} y2={Y(p.y)} stroke={C.axisY} strokeWidth={2} strokeDasharray="5 4" />
    </g>
  );
}

export function FrameChain({ mount0 = 0.2, angle0 = 90 }: { mount0?: number; angle0?: number }) {
  const [pose, setPose] = useState({ x: 1.5, y: 1.1, theta: (20 * Math.PI) / 180 });
  const [mount, setMount] = useState(Number(mount0));
  const [mdeg, setMdeg] = useState(Number(angle0));
  const [target, setTarget] = useState<Vec>({ x: 2.2, y: 2.7 });
  const [frame, setFrame] = useState<Frame>("lidar");
  const svg = useRef<SVGSVGElement>(null);

  const body = useSvgDrag(svg, (p) =>
    setPose((s) => ({ ...s, x: clamp(X.invert(p.x), 0.5, FW - 0.5), y: clamp(Y.invert(p.y), 0.5, FH - 0.5) })),
  );
  const handle = useSvgDrag(svg, (p) => setPose((s) => ({ ...s, theta: Math.atan2(-(p.y - Y(s.y)), p.x - X(s.x)) })));
  const point = useSvgDrag(svg, (p) => setTarget({ x: clamp(X.invert(p.x), 0.1, FW - 0.1), y: clamp(Y.invert(p.y), 0.1, FH - 0.1) }));

  const T_world_robot = makeT(pose.x, pose.y, pose.theta);
  const T_robot_lidar = makeT(mount, 0, (mdeg * Math.PI) / 180);
  const T_world_lidar = mul(T_world_robot, T_robot_lidar);
  const inRobot = apply(inv(T_world_robot), target);
  const inLidar = apply(inv(T_world_lidar), target);
  const lidar = apply(T_world_lidar, { x: 0, y: 0 });
  const lidarTheta = pose.theta + (mdeg * Math.PI) / 180;

  const cx = X(pose.x);
  const cy = Y(pose.y);
  const hx = cx + Math.cos(pose.theta) * HANDLE;
  const hy = cy - Math.sin(pose.theta) * HANDLE;

  const robotAxes = (
    <FrameAxes x={cx} y={cy} theta={pose.theta} length={50} label="" muted={frame !== "robot"} width={frame === "robot" ? 2.6 : 1.8} />
  );
  const lidarAxes = (
    <FrameAxes x={X(lidar.x)} y={Y(lidar.y)} theta={lidarTheta} length={34} label="" muted={frame !== "lidar"} width={frame === "lidar" ? 2.4 : 1.6} />
  );

  const recipe =
    frame === "lidar" ? (
      <Recipe T={T_world_lidar} local={inLidar} />
    ) : frame === "robot" ? (
      <Recipe T={T_world_robot} local={inRobot} />
    ) : (
      <Recipe T={makeT(0, 0, 0)} local={target} />
    );

  return (
    <VizFrame
      title="World, robot, lidar"
      hint="Drag the robot, its handle and the blue point"
      readouts={
        <>
          <Readout label="lidar frame" value={fmtP(inLidar)} color={C.a} big={frame === "lidar"} />
          <Readout label="robot frame" value={fmtP(inRobot)} color={C.signal} big={frame === "robot"} />
          <Readout label="world frame" value={fmtP(target)} color={C.ink} big={frame === "world"} />
        </>
      }
      controls={
        <>
          <Slider label="Lidar mounted ahead of the centre" value={mount} min={0} max={0.4} step={0.05} onChange={setMount} format={(v) => `${v.toFixed(2)} m`} />
          <Slider label="Lidar mounted turned by" value={mdeg} min={-180} max={180} step={5} onChange={setMdeg} format={(v) => `${v.toFixed(0)}°`} />
          <div className="sm:col-span-2">
            <Segmented
              label="Measure the point in the"
              options={[
                { value: "lidar", label: "Lidar frame" },
                { value: "robot", label: "Robot frame" },
                { value: "world", label: "World frame" },
              ]}
              value={frame}
              onChange={setFrame}
            />
          </div>
        </>
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot with a lidar mounted on it, and a point seen by the lidar, with its coordinates in the lidar, robot and world frames">
        {Array.from({ length: Math.round(FW * 2) + 1 }, (_, i) => (
          <line key={`v${i}`} x1={X(i / 2)} x2={X(i / 2)} y1={Y(0)} y2={Y(FH)} stroke={C.line} strokeWidth={i % 2 ? 0.6 : 1} />
        ))}
        {Array.from({ length: Math.round(FH * 2) + 1 }, (_, i) => (
          <line key={`h${i}`} y1={Y(i / 2)} y2={Y(i / 2)} x1={X(0)} x2={X(FW)} stroke={C.line} strokeWidth={i % 2 ? 0.6 : 1} />
        ))}
        <rect x={X(0)} y={Y(FH)} width={FW * PX} height={FH * PX} fill="none" stroke={C.lineStrong} />

        {/* the chain: world origin → robot origin → lidar origin */}
        <line x1={X(0)} y1={Y(0)} x2={cx} y2={cy} stroke={C.ink3} strokeWidth={1.2} strokeDasharray="2 4" />

        <FrameAxes x={X(0)} y={Y(0)} length={48} label="" width={2.6} muted={frame !== "world"} />
        <Label x={X(0) + 10} y={Y(0) - 58} anchor="start" color={C.ink3} size={12}>
          world
        </Label>

        {recipe}

        {/* lidar beam to the point */}
        <line x1={X(lidar.x)} y1={Y(lidar.y)} x2={X(target.x)} y2={Y(target.y)} stroke={C.a} strokeWidth={1.4} opacity={0.7} />

        <g {...body.handlers}>
          <circle cx={cx} cy={cy} r={R + 10} fill="transparent" />
          <RobotGlyph x={cx} y={cy} theta={pose.theta} r={R} />
        </g>
        {frame !== "robot" && robotAxes}
        <Label x={cx - 14} y={cy + R + 22} anchor="middle" color={C.ink2} size={12} weight={600}>
          robot
        </Label>

        {/* the lidar: a small puck with its own frame */}
        {frame !== "lidar" && lidarAxes}
        <circle cx={X(lidar.x)} cy={Y(lidar.y)} r={6.5} fill={C.surface} stroke={C.ink} strokeWidth={2} />
        {frame === "lidar" && lidarAxes}
        {frame === "robot" && robotAxes}

        <g {...handle.handlers}>
          <circle cx={hx} cy={hy} r={16} fill="transparent" />
          <circle cx={hx} cy={hy} r={handle.dragging ? 8 : 6.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </g>

        <g {...point.handlers}>
          <circle cx={X(target.x)} cy={Y(target.y)} r={16} fill="transparent" />
          <circle cx={X(target.x)} cy={Y(target.y)} r={point.dragging ? 8.5 : 7} fill={C.a} stroke={C.surface} strokeWidth={2} />
        </g>
        <Label x={X(target.x) + 12} y={Y(target.y) - 10} anchor="start" color={C.a} weight={600}>
          p
        </Label>
      </svg>
    </VizFrame>
  );
}
