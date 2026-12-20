"use client";

import { useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Obstacle,
  Readout,
  Segmented,
  Slider,
  VizFrame,
  clamp,
  scaleLinear,
  useSvgDrag,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import type { Rect } from "@/lib/sim";

/**
 * Configuration space for a round robot. A disc of radius r touches an obstacle exactly when its
 * centre is inside the obstacle grown by r. So you can shrink the robot to a point and grow the
 * world instead. Drag the robot; switch views; both always agree.
 */

const W = 560;
const PAD = 14;
const PX = 76; // pixels per metre, both axes
const FW = 7.0;
const FH = 3.4;
const H = PAD * 2 + FH * PX;
const X = scaleLinear([0, FW], [PAD, PAD + FW * PX]);
const Y = scaleLinear([0, FH], [PAD + FH * PX, PAD]);

const RECTS: Rect[] = [
  { x0: 1.2, y0: 2.0, x1: 3.3, y1: 2.6 },
  { x0: 4.0, y0: 0.75, x1: 6.2, y1: 1.35 },
  { x0: 1.5, y0: 0.0, x1: 2.3, y1: 0.55 },
];
const PILLAR = { x: 5.3, y: 2.55, r: 0.25 };

function rectGap(p: { x: number; y: number }, r: Rect) {
  const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1);
  const dy = Math.max(r.y0 - p.y, 0, p.y - r.y1);
  if (dx === 0 && dy === 0) return -Math.min(p.x - r.x0, r.x1 - p.x, p.y - r.y0, r.y1 - p.y);
  return Math.hypot(dx, dy);
}

/** Distance from a point to the nearest obstacle surface (negative inside one), and what it is. */
function nearest(p: { x: number; y: number }) {
  const opts: { d: number; name: string }[] = [
    { d: rectGap(p, RECTS[0]), name: "shelf" },
    { d: rectGap(p, RECTS[1]), name: "shelf" },
    { d: rectGap(p, RECTS[2]), name: "box" },
    { d: Math.hypot(p.x - PILLAR.x, p.y - PILLAR.y) - PILLAR.r, name: "pillar" },
    { d: Math.min(p.x, FW - p.x, p.y, FH - p.y), name: "wall" },
  ];
  return opts.reduce((a, b) => (b.d < a.d ? b : a));
}

export function ShrinkTheRobot({ initialView = "disc" }: { initialView?: "disc" | "point" }) {
  const [r, setR] = useState(0.3);
  const [view, setView] = useState<"disc" | "point">(initialView === "point" ? "point" : "disc");
  const [pos, setPos] = useState({ x: 3.6, y: 1.75 });
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();
  const drag = useSvgDrag(svg, (p) => setPos({ x: clamp(X.invert(p.x), 0.05, FW - 0.05), y: clamp(Y.invert(p.y), 0.05, FH - 0.05) }));

  const near = nearest(pos);
  const clear = near.d - r;
  const touching = clear <= 0;
  const rp = r * PX;
  const cx = X(pos.x);
  const cy = Y(pos.y);
  const grown = view === "point";

  // Free space inside the room for the centre: the room shrunk by r.
  const inner = worldRect({ x0: r, y0: r, x1: FW - r, y1: FH - r }, X, Y);
  const room = worldRect({ x0: 0, y0: 0, x1: FW, y1: FH }, X, Y);
  const growFill = mix(C.b, 0.16);

  return (
    <VizFrame
      title="Shrink the robot, grow the world"
      hint="Drag the robot · switch views"
      readouts={
        <>
          <Readout label="radius" value={`${r.toFixed(2)} m`} color={C.ink} />
          <Readout
            label={grown ? "centre to grown obstacles" : "gap to the nearest obstacle"}
            value={touching ? `touching the ${near.name}` : `${clear.toFixed(2)} m`}
            color={touching ? C.b : C.good}
            big
          />
        </>
      }
      controls={
        <>
          <Segmented
            label="Draw it as"
            options={[
              { value: "disc", label: "Robot as a disc" },
              { value: "point", label: "Robot as a point" },
            ]}
            value={view}
            onChange={setView}
          />
          <Slider label="Robot radius" value={r} min={0.1} max={0.6} step={0.05} onChange={setR} format={(v) => `${v.toFixed(2)} m`} />
        </>
      }
    >
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none select-none"
        role="img"
        aria-label="A round robot among shelves. Shown either as a disc, or as a point with every obstacle grown by the robot's radius."
      >
        <HatchDefs id={ids.hatch} />
        <g stroke={C.line} strokeWidth={0.6} pointerEvents="none">
          {Array.from({ length: 13 }, (_, i) => (
            <line key={`gx${i}`} x1={X((i + 1) * 0.5)} x2={X((i + 1) * 0.5)} y1={Y(0)} y2={Y(FH)} />
          ))}
          {Array.from({ length: 6 }, (_, i) => (
            <line key={`gy${i}`} y1={Y((i + 1) * 0.5)} y2={Y((i + 1) * 0.5)} x1={X(0)} x2={X(FW)} />
          ))}
        </g>
        {/* tap anywhere to move the robot there */}
        <rect x={0} y={0} width={W} height={H} fill="transparent" {...drag.handlers} />

        <defs>
          <clipPath id={`${ids.hatch}-room`}>
            <rect {...room} />
          </clipPath>
        </defs>
        {grown && (
          <g pointerEvents="none" clipPath={`url(#${ids.hatch}-room)`}>
            <path
              d={`M${room.x} ${room.y}h${room.width}v${room.height}h${-room.width}Z M${inner.x} ${inner.y}v${inner.height}h${inner.width}v${-inner.height}Z`}
              fill={growFill}
              fillRule="evenodd"
            />
            {RECTS.map((q, i) => {
              const g = worldRect({ x0: q.x0 - r, y0: q.y0 - r, x1: q.x1 + r, y1: q.y1 + r }, X, Y);
              return <rect key={i} {...g} rx={rp} fill={growFill} stroke={C.b} strokeWidth={1.4} strokeDasharray="5 4" />;
            })}
            <circle cx={X(PILLAR.x)} cy={Y(PILLAR.y)} r={(PILLAR.r + r) * PX} fill={growFill} stroke={C.b} strokeWidth={1.4} strokeDasharray="5 4" />
            <rect {...inner} fill="none" stroke={C.b} strokeWidth={1.4} strokeDasharray="5 4" />
          </g>
        )}

        <g pointerEvents="none">
          <rect {...room} fill="none" stroke={C.ink2} strokeWidth={2} />
          {RECTS.map((q, i) => (
            <Obstacle key={i} {...worldRect(q, X, Y)} hatchId={ids.hatch} />
          ))}
          <circle cx={X(PILLAR.x)} cy={Y(PILLAR.y)} r={PILLAR.r * PX} fill={C.surface2} />
          <circle cx={X(PILLAR.x)} cy={Y(PILLAR.y)} r={PILLAR.r * PX} fill={`url(#${ids.hatch})`} stroke={C.ink2} strokeWidth={1.5} />
          {grown && (
            <Label x={X(PILLAR.x)} y={Y(PILLAR.y) - (PILLAR.r + r) * PX - 6} color={C.b} size={12}>
              grown by r
            </Label>
          )}
        </g>

        <g {...drag.handlers}>
          <circle cx={cx} cy={cy} r={Math.max(rp, 22)} fill="transparent" />
          {grown ? (
            <>
              <circle cx={cx} cy={cy} r={rp} fill="none" stroke={C.ink3} strokeWidth={1.2} strokeDasharray="3 4" />
              <line x1={cx - 9} x2={cx + 9} y1={cy} y2={cy} stroke={touching ? C.b : C.ink} strokeWidth={1.6} />
              <line x1={cx} x2={cx} y1={cy - 9} y2={cy + 9} stroke={touching ? C.b : C.ink} strokeWidth={1.6} />
              <circle cx={cx} cy={cy} r={4.5} fill={touching ? C.b : C.ink} stroke={C.surface} strokeWidth={1.5} />
            </>
          ) : (
            <>
              <circle cx={cx} cy={cy} r={rp} fill={mix(touching ? C.b : C.ink, 0.1)} stroke={touching ? C.b : C.ink} strokeWidth={2.2} />
              <line x1={cx} y1={cy} x2={cx + rp} y2={cy} stroke={touching ? C.b : C.ink} strokeWidth={2} strokeLinecap="round" />
              <circle cx={cx} cy={cy} r={3} fill={touching ? C.b : C.ink} />
            </>
          )}
        </g>
      </svg>
    </VizFrame>
  );
}
