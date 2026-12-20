"use client";

import { useRef, useState } from "react";
import { FrameAxes, Label, Readout, RobotGlyph, Slider, VizFrame, clamp, scaleLinear, useSvgDrag } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import type { Vec } from "@/lib/sim";
import { arcPath, fmtP, rot } from "./maths";
import { MatrixView } from "./MatrixView";

/**
 * The same cup seen two ways. On the left, a robot at the origin turns by θ in the world.
 * On the right is the robot's own view, where its axes never move: the cup seems to turn by −θ.
 * Turning the frame by θ means turning the point's coordinates by −θ, which is Rᵀ.
 */

const S = 280;
const PAD = 12;
const SPAN = 2.1;
const PX = (S - 2 * PAD) / (2 * SPAN);
const X = scaleLinear([-SPAN, SPAN], [PAD, S - PAD]);
const Y = scaleLinear([-SPAN, SPAN], [S - PAD, PAD]);
const AX = 1.25; // axis length, metres

function Grid() {
  return (
    <g>
      {[-2, -1, 1, 2].map((g) => (
        <g key={g}>
          <line x1={X(g)} x2={X(g)} y1={Y(-SPAN)} y2={Y(SPAN)} stroke={C.line} />
          <line y1={Y(g)} y2={Y(g)} x1={X(-SPAN)} x2={X(SPAN)} stroke={C.line} />
        </g>
      ))}
    </g>
  );
}

function Cup({ p, onDrag }: { p: Vec; onDrag: ReturnType<typeof useSvgDrag> }) {
  return (
    <g {...onDrag.handlers}>
      <circle cx={X(p.x)} cy={Y(p.y)} r={16} fill="transparent" />
      <circle cx={X(p.x)} cy={Y(p.y)} r={onDrag.dragging ? 8.5 : 7} fill={C.a} stroke={C.surface} strokeWidth={2} />
    </g>
  );
}

/** Dashed path from the origin: a along a unit direction u, then b along v. */
function Recipe({ a, b, u, v }: { a: number; b: number; u: Vec; v: Vec }) {
  const e = { x: u.x * a, y: u.y * a };
  const end = { x: e.x + v.x * b, y: e.y + v.y * b };
  return (
    <g>
      <line x1={X(0)} y1={Y(0)} x2={X(e.x)} y2={Y(e.y)} stroke={C.axisX} strokeWidth={1.8} strokeDasharray="4 4" />
      <line x1={X(e.x)} y1={Y(e.y)} x2={X(end.x)} y2={Y(end.y)} stroke={C.axisY} strokeWidth={1.8} strokeDasharray="4 4" />
    </g>
  );
}

export function PointOrFrame({ theta0 = 50 }: { theta0?: number }) {
  const [deg, setDeg] = useState(Number(theta0));
  const [cup, setCup] = useState<Vec>({ x: 1.5, y: 0.9 });
  const left = useRef<SVGSVGElement>(null);
  const right = useRef<SVGSVGElement>(null);
  const th = (deg * Math.PI) / 180;
  const c = Math.cos(th);
  const s = Math.sin(th);

  const inWorld = (q: Vec): Vec => ({ x: clamp(X.invert(q.x), -1.9, 1.9), y: clamp(Y.invert(q.y), -1.9, 1.9) });
  const dragL = useSvgDrag(left, (q) => setCup(inWorld(q)));
  const dragR = useSvgDrag(right, (q) => setCup(rot(inWorld(q), th)));

  const local = rot(cup, -th); // Rᵀ p
  const r = Math.hypot(cup.x, cup.y);
  const a0 = Math.atan2(cup.y, cup.x);
  const O = { x: X(0), y: Y(0) };

  return (
    <VizFrame
      title="Turn the frame, or turn the point?"
      hint="Turn the robot · drag the cup"
      readouts={
        <>
          <Readout label="cup, world frame" value={fmtP(cup)} />
          <Readout label="cup, robot frame" value={fmtP(local)} color={C.signal} big />
        </>
      }
      controls={<Slider label="Robot's heading θ" value={deg} min={-180} max={180} step={1} onChange={setDeg} format={(v) => `${v.toFixed(0)}°`} />}
      caption="The robot turns by θ. From where it sits, its own axes never move, so the cup seems to swing the other way, by −θ."
    >
      <div className="grid gap-3 px-3 pt-3 sm:grid-cols-2">
        <div>
          <p className="px-1 pb-1 text-xs font-medium text-ink-3">Seen from the world</p>
          <svg ref={left} viewBox={`0 0 ${S} ${S}`} className="w-full select-none" role="img" aria-label="A robot at the origin turned by theta, and a cup, drawn in the world frame">
            <Grid />
            <FrameAxes x={O.x} y={O.y} length={AX * PX} muted labels={["x", "y"]} width={1.6} />
            <Recipe a={local.x} b={local.y} u={{ x: c, y: s }} v={{ x: -s, y: c }} />
            {Math.abs(deg) > 2 && <path d={arcPath(O.x, O.y, 30, 0, th)} fill="none" stroke={C.signal} strokeWidth={2} />}
            <RobotGlyph x={O.x} y={O.y} theta={th} r={13} />
            <FrameAxes x={O.x} y={O.y} theta={th} length={AX * PX} />
            <Cup p={cup} onDrag={dragL} />
            <Label x={X(cup.x)} y={Y(cup.y) - 14} color={C.a} weight={600}>
              cup
            </Label>
          </svg>
        </div>
        <div>
          <p className="px-1 pb-1 text-xs font-medium text-ink-3">Seen from the robot</p>
          <svg ref={right} viewBox={`0 0 ${S} ${S}`} className="w-full select-none" role="img" aria-label="The same scene from the robot's point of view: its axes stay put and the cup appears turned the other way">
            <Grid />
            <FrameAxes x={O.x} y={O.y} theta={-th} length={AX * PX} muted labels={["x", "y"]} width={1.6} />
            <Recipe a={local.x} b={local.y} u={{ x: 1, y: 0 }} v={{ x: 0, y: 1 }} />
            {/* where the cup would be if the robot hadn't turned, and its apparent swing */}
            <circle cx={X(cup.x)} cy={Y(cup.y)} r={5} fill="none" stroke={C.ink3} strokeWidth={1.5} strokeDasharray="2 2" />
            {Math.abs(deg) > 2 && r > 0.2 && <path d={arcPath(O.x, O.y, r * PX, a0, a0 - th)} fill="none" stroke={C.grad} strokeWidth={2} strokeDasharray="4 4" />}
            <RobotGlyph x={O.x} y={O.y} theta={0} r={13} />
            <FrameAxes x={O.x} y={O.y} theta={0} length={AX * PX} />
            <Cup p={local} onDrag={dragR} />
            <Label x={X(local.x)} y={Y(local.y) - 14} color={C.a} weight={600}>
              cup
            </Label>
            {Math.abs(deg) > 12 && r > 0.4 && (
              <Label x={X(Math.cos(a0 - th / 2) * (r + 0.28))} y={Y(Math.sin(a0 - th / 2) * (r + 0.28)) + 4} color={C.gradInk} weight={600} mono>
                {`−θ`}
              </Label>
            )}
          </svg>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 pt-3 pb-4 text-sm text-ink-2">
        <MatrixView
          label="Rᵀ ="
          values={[
            [c, s],
            [-s, c],
          ]}
          rowColors={[C.axisX, C.axisY]}
          rowCaptions={[
            { text: "robot's x axis", color: C.axisX },
            { text: "robot's y axis", color: C.axisY },
          ]}
        />
        <span className="font-mono text-[13px] tabular-nums">
          Rᵀ × <span style={{ color: C.ink }}>{fmtP(cup)}</span> = <span style={{ color: C.signal }}>{fmtP(local)}</span>
        </span>
      </div>
    </VizFrame>
  );
}
