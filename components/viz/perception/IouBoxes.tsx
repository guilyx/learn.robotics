"use client";

import { useRef, useState } from "react";
import { Label, Readout, VizFrame, clamp, useSvgDrag } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { area, intersection, iou, type Box } from "./vision";

/**
 * Intersection over union. The ink box is where an object really is; drag the blue detection
 * over it (and resize it from its corner). IoU is the shared area divided by the area the
 * two cover together.
 */

const W = 560;
const H = 290;
const TRUTH: Box = { x0: 150, y0: 60, x1: 290, y1: 200 };

export function IouBoxes() {
  const [b, setB] = useState<Box>({ x0: 350, y0: 100, x1: 470, y1: 220 });
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const move = useSvgDrag(
    svg,
    (p) => {
      setB((s) => {
        if (!grab.current) grab.current = { dx: p.x - s.x0, dy: p.y - s.y0 };
        const w = s.x1 - s.x0;
        const h = s.y1 - s.y0;
        const x0 = clamp(p.x - grab.current.dx, 4, W - 4 - w);
        const y0 = clamp(p.y - grab.current.dy, 4, H - 4 - h);
        return { x0, y0, x1: x0 + w, y1: y0 + h };
      });
    },
    () => {
      grab.current = null;
    },
  );
  const resize = useSvgDrag(svg, (p) =>
    setB((s) => ({ ...s, x1: clamp(p.x, s.x0 + 30, W - 4), y1: clamp(p.y, s.y0 + 30, H - 4) })),
  );

  const inter = intersection(TRUTH, b);
  const iArea = inter ? area(inter) : 0;
  const uArea = area(TRUTH) + area(b) - iArea;
  const score = iou(TRUTH, b);
  const fmt = (v: number) => Math.round(v).toLocaleString("en-GB");

  return (
    <VizFrame
      title="Intersection over union"
      hint="Drag the blue box · resize from its corner"
      readouts={
        <>
          <Readout label="overlap" value={`${fmt(iArea)} px²`} color={C.violet} />
          <Readout label="union" value={`${fmt(uArea)} px²`} color={C.ink2} />
          <Readout label="IoU" value={score.toFixed(2)} color={score > 0.5 ? C.good : C.ink} big />
          <Readout label="counts as" value={score > 0.5 ? "the same object" : "different objects"} color={score > 0.5 ? C.good : C.ink3} />
        </>
      }
      caption="IoU = overlap ÷ the area both boxes cover together. 1 means the boxes match exactly; 0 means they don't touch. Above 0.5 is the usual line for “the same object”."
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Two boxes and the area they share">
        <rect x={TRUTH.x0} y={TRUTH.y0} width={TRUTH.x1 - TRUTH.x0} height={TRUTH.y1 - TRUTH.y0} fill={mix(C.ink3, 0.1)} stroke={C.ink} strokeWidth={2.2} />
        <g {...move.handlers}>
          <rect x={b.x0} y={b.y0} width={b.x1 - b.x0} height={b.y1 - b.y0} fill={mix(C.a, 0.12)} stroke={C.a} strokeWidth={2.4} />
        </g>
        {inter && (
          <rect
            x={inter.x0}
            y={inter.y0}
            width={inter.x1 - inter.x0}
            height={inter.y1 - inter.y0}
            fill={mix(C.violet, 0.4)}
            stroke={C.violet}
            strokeWidth={1.5}
            pointerEvents="none"
          />
        )}
        <Label x={TRUTH.x0} y={TRUTH.y1 + 18} anchor="start" color={C.ink} size={12} weight={600}>
          where the object really is
        </Label>
        <Label x={b.x0} y={b.y0 - 8} anchor="start" color={C.a} size={12} weight={600}>
          detection
        </Label>
        <g {...resize.handlers}>
          <circle cx={b.x1} cy={b.y1} r={16} fill="transparent" />
          <rect x={b.x1 - 6} y={b.y1 - 6} width={12} height={12} rx={2} fill={C.a} stroke={C.surface} strokeWidth={1.5} />
        </g>
      </svg>
    </VizFrame>
  );
}
