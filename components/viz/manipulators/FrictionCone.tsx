"use client";

import { useRef, useState } from "react";
import { Arrow, Label, Readout, Slider, VizFrame, useSvgDrag } from "@/components/viz/kit";
import { C, withAlpha } from "@/lib/palette";
import { rnd } from "./arm";

/**
 * One fingertip pressing on a surface. Drag the end of the force arrow to choose how the finger
 * pushes. Friction can supply a sideways force up to μ times the push into the surface: every
 * push inside the cone holds, outside it slips, and a finger can never pull.
 */

const W = 560;
const H = 238;
const CX = 280; // contact point
const CY = 176;
const PXN = 4; // px per newton
const MAXN = 34;

export function FrictionCone() {
  const [mu, setMu] = useState(0.5);
  const [tail, setTail] = useState({ x: CX - 36, y: CY - 112 });
  const svg = useRef<SVGSVGElement>(null);

  const drag = useSvgDrag(svg, (p) => {
    let dx = p.x - CX;
    let dy = p.y - CY;
    const len = Math.hypot(dx, dy);
    if (len > MAXN * PXN) {
      dx *= (MAXN * PXN) / len;
      dy *= (MAXN * PXN) / len;
    }
    setTail({ x: CX + dx, y: Math.min(H - 18, CY + dy) });
  });

  // force the finger applies to the object: from the tail towards the contact
  const fx = (CX - tail.x) / PXN; // sideways (+ right)
  const fy = (CY - tail.y) / PXN; // into the surface (+ down)
  const normal = fy;
  const side = Math.abs(fx);
  const len = Math.hypot(fx, fy);
  const pulling = normal < 0.3 && len > 0.5;
  const holds = !pulling && side <= mu * normal + 1e-9;
  const verdict = len < 0.5 ? null : pulling ? "pull" : holds ? "holds" : "slips";

  const half = Math.atan(mu);
  const coneLen = 150;
  const lx = CX - Math.sin(half) * coneLen;
  const rx = CX + Math.sin(half) * coneLen;
  const ty = CY - Math.cos(half) * coneLen;
  const arrowColor = verdict === "holds" || verdict === null ? C.signal : C.b;
  const fingerX = verdict === "slips" ? CX + Math.sign(fx) * 26 : CX;

  return (
    <VizFrame
      title="A fingertip on a surface"
      hint="Drag the end of the arrow · change μ"
      readouts={
        <>
          <Readout label="push into surface" value={`${Math.max(0, normal).toFixed(1)} N`} />
          <Readout label="sideways" value={`${side.toFixed(1)} N`} color={C.gradInk} />
          <Readout label="friction can give" value={`${(mu * Math.max(0, normal)).toFixed(1)} N`} color={C.a} />
          {verdict && (
            <Readout
              label={verdict === "holds" ? "✓" : "✗"}
              value={verdict === "holds" ? "holds" : verdict === "slips" ? "slips" : "can't pull"}
              color={verdict === "holds" ? C.good : C.bad}
              big
            />
          )}
        </>
      }
      controls={
        <Slider
          label="Friction coefficient μ"
          value={mu}
          min={0.1}
          max={1.2}
          step={0.05}
          onChange={setMu}
          format={(v) => `${v.toFixed(2)}  (cone half-angle ${((Math.atan(v) * 180) / Math.PI).toFixed(0)}°)`}
          color={C.a}
        />
      }
      caption="The arrow is the force the finger puts on the object: drag its tail, its head is the contact. Grippy rubber pads on a clean, dry box give μ of roughly 0.5 to 1; a wet or oily surface can drop below 0.2."
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A friction cone at a fingertip contact">
        {/* the object */}
        <rect x={40} y={CY} width={W - 80} height={H - CY - 6} rx={6} fill={C.surface3} stroke={C.ink2} strokeWidth={1.5} />
        <Label x={56} y={H - 18} anchor="start" color={C.ink3} size={12}>
          the object
        </Label>

        {/* friction cone */}
        <path d={`M${CX} ${CY} L${rnd(lx)} ${rnd(ty)} L${rnd(rx)} ${rnd(ty)} Z`} fill={withAlpha(C.a, 0.12)} stroke="none" />
        <line x1={CX} y1={CY} x2={rnd(lx)} y2={rnd(ty)} stroke={C.a} strokeWidth={2} />
        <line x1={CX} y1={CY} x2={rnd(rx)} y2={rnd(ty)} stroke={C.a} strokeWidth={2} />
        <Label x={rnd(rx) + 6} y={rnd(ty) + 14} anchor="start" color={C.a} weight={600} size={12}>
          friction cone
        </Label>
        <line x1={CX} x2={CX} y1={CY} y2={CY - coneLen - 10} stroke={C.ink3} strokeDasharray="3 4" />
        <Label x={CX} y={CY - coneLen - 16} color={C.ink3} size={11}>
          normal
        </Label>

        {/* the fingertip */}
        <g opacity={verdict === "pull" ? 0.45 : 1}>
          <rect x={fingerX - 15} y={CY - 52 - (verdict === "pull" ? 14 : 0)} width={30} height={52} rx={14} fill="none" stroke={C.ink} strokeWidth={2.2} />
        </g>
        {verdict === "slips" && (
          <Arrow from={{ x: CX + Math.sign(fx) * 20, y: CY + 14 }} to={{ x: CX + Math.sign(fx) * 70, y: CY + 14 }} color={C.grad} width={3} head={10} />
        )}

        {/* components */}
        {verdict && !pulling && (
          <g>
            <line x1={rnd(tail.x)} y1={rnd(tail.y)} x2={CX} y2={rnd(tail.y)} stroke={C.gradInk} strokeWidth={1.5} strokeDasharray="4 4" />
            <line x1={CX} y1={rnd(tail.y)} x2={CX} y2={CY} stroke={C.ink2} strokeWidth={1.5} strokeDasharray="4 4" />
          </g>
        )}

        {/* the force */}
        <Arrow from={tail} to={{ x: CX, y: CY }} color={arrowColor} width={3} head={12} />
        <g {...drag.handlers}>
          <circle cx={rnd(tail.x)} cy={rnd(tail.y)} r={20} fill="transparent" />
          <circle cx={rnd(tail.x)} cy={rnd(tail.y)} r={drag.dragging ? 9 : 7.5} fill={arrowColor} stroke={C.surface} strokeWidth={2} />
        </g>
        {verdict === "pull" && (
          <Label x={CX} y={CY + 40} color={C.b} weight={600} size={13}>
            a finger can push, but it can't pull
          </Label>
        )}
        {verdict === "slips" && (
          <Label x={CX + Math.sign(fx) * 45} y={CY + 40} color={C.b} weight={600} size={13}>
            slips
          </Label>
        )}
      </svg>
    </VizFrame>
  );
}
