"use client";

import { Arrow, VizFrame, Label } from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * The closed loop as a block diagram: target, error, controller, motors, robot, sensor, and back.
 * Signals are drawn as moving dashes so the direction of the loop is obvious.
 */

const W = 560;
const H = 230;

function Block({ x, y, w, title, sub, color }: { x: number; y: number; w: number; title: string; sub: string; color: string }) {
  return (
    <g>
      <rect x={x - w / 2} y={y - 26} width={w} height={52} rx={12} fill={C.surface2} stroke={color} strokeWidth={1.8} />
      <text x={x} y={y - 3} textAnchor="middle" fontSize={14} fontWeight={600} fill={color}>
        {title}
      </text>
      <text x={x} y={y + 15} textAnchor="middle" fontSize={11.5} fill={C.ink3}>
        {sub}
      </text>
    </g>
  );
}

export function FeedbackDiagram() {
  const yTop = 78;
  const yBot = 180;
  const flow = "animate-[dash_1s_linear_infinite] motion-reduce:animate-none";
  return (
    <VizFrame title="A closed loop, drawn as boxes" caption="Follow the arrows: the measurement goes back to the start, so every decision uses fresh news.">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Feedback loop block diagram">
        {/* target in */}
        <Label x={36} y={yTop - 14} color={C.a} weight={600}>
          target
        </Label>
        <Arrow from={{ x: 14, y: yTop }} to={{ x: 82, y: yTop }} color={C.a} />
        {/* comparator */}
        <circle cx={98} cy={yTop} r={15} fill={C.surface} stroke={C.ink2} strokeWidth={1.8} />
        <path d={`M90 ${yTop - 8} L106 ${yTop + 8} M106 ${yTop - 8} L90 ${yTop + 8}`} stroke={C.ink3} strokeWidth={1.4} />
        <text x={74} y={yTop - 8} fontSize={15} fontWeight={600} fill={C.ink2}>
          +
        </text>
        <text x={38} y={yTop + 36} fontSize={12} fill={C.ink3}>
          compare
        </text>
        {/* error → controller */}
        <line x1={113} y1={yTop} x2={150} y2={yTop} stroke={C.b} strokeWidth={2} strokeDasharray="4 10" className={flow} />
        <Arrow from={{ x: 148, y: yTop }} to={{ x: 158, y: yTop }} color={C.b} />
        <Label x={136} y={yTop - 34} color={C.b} weight={600} size={12}>
          error
        </Label>
        <Block x={214} y={yTop} w={108} title="Think" sub="controller" color={C.violet} />
        {/* command → motors */}
        <line x1={268} y1={yTop} x2={302} y2={yTop} stroke={C.signal} strokeWidth={2} strokeDasharray="4 10" className={flow} />
        <Arrow from={{ x: 300, y: yTop }} to={{ x: 310, y: yTop }} color={C.signal} />
        <Label x={289} y={yTop - 34} color={C.signal} weight={600} size={12}>
          command
        </Label>
        <Block x={366} y={yTop} w={108} title="Act" sub="motors" color={C.signal} />
        {/* the robot moves in the world */}
        <line x1={420} y1={yTop} x2={486} y2={yTop} stroke={C.ink2} strokeWidth={2} strokeDasharray="4 10" className={flow} />
        <Arrow from={{ x: 484, y: yTop }} to={{ x: 494, y: yTop }} color={C.ink2} />
        <Label x={516} y={yTop - 46} color={C.ink} weight={600} size={12}>
          the robot
        </Label>
        <Label x={516} y={yTop - 31} color={C.ink3} size={11}>
          moves
        </Label>
        <circle cx={516} cy={yTop} r={20} fill={C.surface} stroke={C.ink} strokeWidth={2} />
        <line x1={516} y1={yTop} x2={536} y2={yTop} stroke={C.ink} strokeWidth={2} />
        {/* down and back */}
        <line x1={516} y1={yTop + 20} x2={516} y2={yBot} stroke={C.ink2} strokeWidth={2} strokeDasharray="4 10" className={flow} />
        <line x1={516} y1={yBot} x2={426} y2={yBot} stroke={C.ink2} strokeWidth={2} />
        <Arrow from={{ x: 440, y: yBot }} to={{ x: 422, y: yBot }} color={C.ink2} />
        <Block x={366} y={yBot} w={108} title="Sense" sub="sensor" color={C.a} />
        <line x1={312} y1={yBot} x2={98} y2={yBot} stroke={C.a} strokeWidth={2} strokeDasharray="4 10" className={flow} style={{ animationDirection: "reverse" }} />
        <Label x={205} y={yBot - 12} color={C.a} weight={600} size={12}>
          measurement
        </Label>
        <line x1={98} y1={yBot} x2={98} y2={yTop + 30} stroke={C.a} strokeWidth={2} />
        <Arrow from={{ x: 98, y: yTop + 40 }} to={{ x: 98, y: yTop + 16 }} color={C.a} />
        <text x={106} y={yTop + 34} fontSize={17} fontWeight={600} fill={C.ink2}>
          −
        </text>
      </svg>
    </VizFrame>
  );
}
