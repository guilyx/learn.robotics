"use client";

import { useMemo, useRef, useState } from "react";
import {
  Label,
  Readout,
  VizFrame,
  clamp,
  scaleLinear,
  useReadableFontSize,
  useSvgDrag,
  useSvgIds,
  HatchDefs,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { deg } from "@/lib/sim";
import { ARM, armHits, armJoints, cspaceGrid, type Circle } from "./rrt";

/**
 * Configuration space of a two-link arm. Left: the arm seen from above, with a round obstacle
 * you can drag. Right: every pose of the arm as one point (θ1 across, θ2 up). The crimson region
 * is every pose that hits the obstacle. Drag the point on the right to move the arm.
 */

const W = 560;
const SIDE = 236;
const TOP = 12;
const N = 90; // C-space cells per side (4° each)
const WS = { x0: 14, y0: TOP, size: SIDE }; // workspace panel
const CS = { x0: W - 14 - SIDE, y0: TOP, size: SIDE }; // C-space panel
const H = TOP + SIDE + 46;
// workspace: ±2 m around the base, same scale on both axes
const WX = scaleLinear([-2, 2], [WS.x0, WS.x0 + SIDE]);
const WY = scaleLinear([-2, 2], [WS.y0 + SIDE, WS.y0]);
// C-space: θ1 across, θ2 up, both −180°…180°
const CX = scaleLinear([-Math.PI, Math.PI], [CS.x0, CS.x0 + SIDE]);
const CY = scaleLinear([-Math.PI, Math.PI], [CS.y0 + SIDE, CS.y0]);

const wrap = (a: number) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

export function CSpaceArm() {
  const [q, setQ] = useState({ t1: 0.5, t2: 1.2 });
  const [obs, setObs] = useState<Circle>({ x: 1.15, y: -0.55, r: 0.3 });
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();
  const [fRef, fs] = useReadableFontSize<SVGGElement>(11, 18);

  const hit = useMemo(() => cspaceGrid([obs], N), [obs]);
  const colliding = armHits(q.t1, q.t2, [obs]);
  const j = armJoints(q.t1, q.t2);

  const dragQ = useSvgDrag(svg, (p) =>
    setQ({ t1: clamp(CX.invert(p.x), -Math.PI, Math.PI - 1e-6), t2: clamp(CY.invert(p.y), -Math.PI, Math.PI - 1e-6) }),
  );
  const dragObs = useSvgDrag(svg, (p) =>
    setObs((o) => ({ ...o, x: clamp(WX.invert(p.x), -1.7, 1.7), y: clamp(WY.invert(p.y), -1.7, 1.7) })),
  );

  // collision cells, merged into runs along each row
  const cell = SIDE / N;
  const runs: { x: number; y: number; w: number }[] = [];
  for (let row = 0; row < N; row++) {
    let start = -1;
    for (let col = 0; col <= N; col++) {
      const on = col < N && hit[row * N + col] === 1;
      if (on && start < 0) start = col;
      if (!on && start >= 0) {
        runs.push({ x: CS.x0 + start * cell, y: CS.y0 + row * cell, w: (col - start) * cell });
        start = -1;
      }
    }
  }

  const armColor = colliding ? C.b : C.ink;
  const tick = (v: number) => `${v}°`;

  return (
    <VizFrame
      title="Every pose is a point"
      hint="Drag the dot on the right · drag the obstacle"
      readouts={
        <>
          <Readout label="θ1" value={`${deg(q.t1).toFixed(0)}°`} />
          <Readout label="θ2" value={`${deg(q.t2).toFixed(0)}°`} />
          <Readout label="this pose" value={colliding ? "hits the obstacle" : "free"} color={colliding ? C.b : C.ink} big />
        </>
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-link arm and its configuration space">
        <HatchDefs id={ids.hatch} />
        <g ref={fRef} fontSize={fs}>
          {/* workspace */}
          <rect x={WS.x0} y={WS.y0} width={SIDE} height={SIDE} fill={C.surface} stroke={C.lineStrong} />
          {[-1, 0, 1].map((v) => (
            <g key={v}>
              <line x1={WX(v)} x2={WX(v)} y1={WY(-2)} y2={WY(2)} stroke={C.line} />
              <line y1={WY(v)} y2={WY(v)} x1={WX(-2)} x2={WX(2)} stroke={C.line} />
            </g>
          ))}
          <circle cx={WX(0)} cy={WY(0)} r={(ARM.l1 + ARM.l2) * (SIDE / 4)} fill="none" stroke={C.lineStrong} strokeDasharray="3 4" />
          <g {...dragObs.handlers}>
            <circle cx={WX(obs.x)} cy={WY(obs.y)} r={obs.r * (SIDE / 4)} fill={C.surface2} />
            <circle cx={WX(obs.x)} cy={WY(obs.y)} r={obs.r * (SIDE / 4)} fill={`url(#${ids.hatch})`} stroke={C.ink2} strokeWidth={1.5} />
          </g>
          <g pointerEvents="none" strokeLinecap="round">
            <line x1={WX(j.base.x)} y1={WY(j.base.y)} x2={WX(j.elbow.x)} y2={WY(j.elbow.y)} stroke={armColor} strokeWidth={7} />
            <line x1={WX(j.elbow.x)} y1={WY(j.elbow.y)} x2={WX(j.hand.x)} y2={WY(j.hand.y)} stroke={armColor} strokeWidth={6} />
            <circle cx={WX(0)} cy={WY(0)} r={6} fill={C.surface} stroke={C.ink} strokeWidth={2} />
            <circle cx={WX(j.elbow.x)} cy={WY(j.elbow.y)} r={4.5} fill={C.surface} stroke={armColor} strokeWidth={2} />
            <circle cx={WX(j.hand.x)} cy={WY(j.hand.y)} r={4} fill={armColor} />
          </g>
          <text x={WS.x0 + SIDE / 2} y={WS.y0 + SIDE + fs + 8} textAnchor="middle" fill={C.ink2}>
            the arm, from above
          </text>

          {/* configuration space */}
          <rect x={CS.x0} y={CS.y0} width={SIDE} height={SIDE} fill={C.surface} stroke={C.lineStrong} />
          <g shapeRendering="crispEdges">
            {runs.map((r, i) => (
              <rect key={i} x={r.x} y={r.y} width={r.w} height={cell + 0.3} fill={mix(C.b, 0.42)} />
            ))}
          </g>
          {[-90, 0, 90].map((v) => (
            <g key={v}>
              <line x1={CX((v * Math.PI) / 180)} x2={CX((v * Math.PI) / 180)} y1={CY(-Math.PI)} y2={CY(Math.PI)} stroke={C.line} />
              <line y1={CY((v * Math.PI) / 180)} y2={CY((v * Math.PI) / 180)} x1={CX(-Math.PI)} x2={CX(Math.PI)} stroke={C.line} />
            </g>
          ))}
          <rect x={CS.x0} y={CS.y0} width={SIDE} height={SIDE} fill="none" stroke={C.lineStrong} />
          <g fontFamily="var(--font-geist-mono), monospace" fill={C.ink3} fontSize={fs * 0.9}>
            {[-180, 0, 180].map((v) => (
              <text key={v} x={CX((v * Math.PI) / 180)} y={CS.y0 + SIDE + fs} textAnchor={v < 0 ? "start" : v > 0 ? "end" : "middle"}>
                {tick(v)}
              </text>
            ))}
          </g>
          <text x={CS.x0 + SIDE / 2} y={CS.y0 + SIDE + 2 * fs + 6} textAnchor="middle" fill={C.ink2}>
            θ1 (shoulder) →
          </text>
          <text transform={`translate(${CS.x0 - 8} ${CS.y0 + SIDE / 2}) rotate(-90)`} textAnchor="middle" fill={C.ink2}>
            θ2 (elbow) →
          </text>
          <g {...dragQ.handlers}>
            <rect x={CS.x0} y={CS.y0} width={SIDE} height={SIDE} fill="transparent" />
            <circle cx={CX(q.t1)} cy={CY(wrap(q.t2))} r={dragQ.dragging ? 8 : 6.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
          </g>
          <Label x={CX(q.t1)} y={CY(q.t2) - 12} color={C.signal} weight={600} size={fs}>
            this pose
          </Label>
        </g>
      </svg>
    </VizFrame>
  );
}
