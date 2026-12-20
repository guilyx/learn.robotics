"use client";

import { useRef, useState } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Readout,
  Slider,
  VizFrame,
  clamp,
  scaleLinear,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { INSCRIBED, LETHAL, costOf } from "./nav";

/**
 * What a costmap cell costs, as a function of how far it is from the nearest obstacle.
 * The top strip shows the robot (seen from above, cut through its middle) next to a wall;
 * drag it closer and watch the cost at its centre climb through the four kinds of cell.
 */

const W = 560;
const L = 78;
const R = W - 18;
const XMAX = 1.2;
const X = scaleLinear([0, XMAX], [L, R]);
const STRIP = { top: 10, h: 70 };
const PY = scaleLinear([0, 260], [292, 110]);
const H = 344;

function kind(d: number, r: number, m: number) {
  if (d <= 1e-9) return { name: "lethal", color: C.b };
  if (d <= r + 1e-9) return { name: "inscribed", color: C.b };
  if (d <= r + m + 1e-9) return { name: "inflated", color: C.gradInk };
  return { name: "free", color: C.good };
}

export function InflationProfile() {
  const [r, setR] = useState(0.25);
  const [m, setM] = useState(0.5);
  const [k, setK] = useState(4);
  const [d, setD] = useState(0.6);
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();
  const drag = useSvgDrag(svg, (p) => setD(Math.round(clamp(X.invert(p.x), 0, XMAX) * 100) / 100));

  const c = costOf(d, r, m, k);
  const kd = kind(d, r, m);
  const curve: string[] = [];
  for (let i = 0; i <= 240; i++) {
    const x = (i / 240) * XMAX;
    const v = x === 0 ? LETHAL : costOf(x, r, m, k);
    curve.push(`${i ? "L" : "M"}${X(x).toFixed(1)} ${PY(v).toFixed(1)}`);
  }
  const mid = STRIP.top + STRIP.h / 2;
  const rp = (X(r) - X(0));

  return (
    <VizFrame
      title="How much is a cell worth?"
      hint="Drag the robot towards the wall"
      readouts={
        <>
          <Readout label="centre to wall" value={`${d.toFixed(2)} m`} color={C.ink} />
          <Readout label="cost here" value={`${c} · ${kd.name}`} color={kd.color} big />
        </>
      }
      controls={
        <>
          <Slider label="Robot radius" value={r} min={0.1} max={0.4} step={0.05} onChange={setR} format={(v) => `${v.toFixed(2)} m`} />
          <Slider label="Inflation margin" value={m} min={0} max={0.8} step={0.05} onChange={setM} format={(v) => `${v.toFixed(2)} m`} />
          <Slider label="How fast the cost fades" value={k} min={1} max={10} step={0.5} onChange={setK} format={(v) => `${v.toFixed(1)} per m`} />
        </>
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none" role="img" aria-label="Cost of a cell against its distance from an obstacle, with a robot next to a wall">
        <HatchDefs id={ids.hatch} />
        <defs>
          <clipPath id={`${ids.hatch}-strip`}>
            <rect x={X(0)} y={STRIP.top} width={R - X(0)} height={STRIP.h} />
          </clipPath>
        </defs>
        {/* top strip: wall + robot from above */}
        <rect x={X(0)} y={STRIP.top} width={R - X(0)} height={STRIP.h} fill={C.surface} stroke={C.line} />
        <rect x={L - 40} y={STRIP.top} width={40} height={STRIP.h} fill={C.surface2} />
        <rect x={L - 40} y={STRIP.top} width={40} height={STRIP.h} fill={`url(#${ids.hatch})`} stroke={C.ink2} strokeWidth={1.5} />
        <Label x={L - 20} y={STRIP.top + STRIP.h + 16} color={C.ink3} size={11}>
          wall
        </Label>
        <g clipPath={`url(#${ids.hatch}-strip)`} pointerEvents="none">
          <circle cx={X(d)} cy={mid} r={rp} fill={mix(d <= r ? C.b : C.ink, 0.08)} stroke={d <= r ? C.b : C.ink} strokeWidth={2} />
        </g>
        <line x1={X(d) - rp} x2={X(d)} y1={mid} y2={mid} stroke={C.ink3} strokeDasharray="3 3" />
        <Label x={X(d) - rp / 2} y={mid - 6} color={C.ink3} size={11}>
          r
        </Label>
        <g {...drag.handlers}>
          <circle cx={X(d)} cy={mid} r={18} fill="transparent" />
          <circle cx={X(d)} cy={mid} r={5} fill={C.ink} stroke={C.surface} strokeWidth={1.5} />
        </g>

        {/* bands */}
        <rect x={X(0)} y={PY(260)} width={X(Math.min(r, XMAX)) - X(0)} height={PY(0) - PY(260)} fill={mix(C.b, 0.2)} />
        <rect
          x={X(Math.min(r, XMAX))}
          y={PY(260)}
          width={X(Math.min(r + m, XMAX)) - X(Math.min(r, XMAX))}
          height={PY(0) - PY(260)}
          fill={mix(C.b, 0.08)}
        />
        <Axes x={X} y={PY} xTicks={[0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2]} yTicks={[0, 100, 200]} xLabel="Distance from the obstacle (m)" yLabel="Cost" grid={false} />
        <Label x={(X(0) + X(r)) / 2} y={PY(260) + 14} color={C.b} size={11} weight={600}>
          inscribed
        </Label>
        {m >= 0.15 && (
          <Label x={(X(r) + X(Math.min(r + m, XMAX))) / 2} y={PY(260) + 14} color={C.gradInk} size={11} weight={600}>
            inflated
          </Label>
        )}
        {r + m < XMAX - 0.15 && (
          <Label x={(X(r + m) + X(XMAX)) / 2} y={PY(260) + 14} color={C.good} size={11} weight={600}>
            free
          </Label>
        )}
        <line x1={X(0)} x2={X(XMAX)} y1={PY(INSCRIBED)} y2={PY(INSCRIBED)} stroke={C.ink3} strokeDasharray="2 4" />
        <path d={curve.join(" ")} fill="none" stroke={C.b} strokeWidth={2.4} />
        <circle cx={X(0)} cy={PY(LETHAL)} r={4} fill={C.b} />
        {/* the robot's centre on the chart */}
        <line x1={X(d)} x2={X(d)} y1={STRIP.top + STRIP.h} y2={PY(0)} stroke={C.ink} strokeDasharray="3 3" />
        <circle cx={X(d)} cy={PY(d === 0 ? LETHAL : c)} r={5.5} fill={kd.color} stroke={C.surface} strokeWidth={1.5} />
        <g {...drag.handlers}>
          <rect x={X(d) - 14} y={PY(260)} width={28} height={PY(0) - PY(260)} fill="transparent" />
        </g>
      </svg>
    </VizFrame>
  );
}
