"use client";

import { useRef, useState } from "react";
import {
  Label,
  Readout,
  RobotGlyph,
  VizFrame,
  clamp,
  scaleLinear,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { deg } from "@/lib/sim";
import { GoalTarget, polyline } from "./parts";
import { pursuit } from "./nav";

/**
 * The geometry of pure pursuit. The robot faces right; drag the lookahead point anywhere.
 * The only circle that leaves the robot along its heading and passes through the point has
 * curvature κ = 2 sin α / L.
 */

const W = 560;
const PX = 108;
const FW = 5.0;
const FH = 2.8;
const PAD = 10;
const H = FH * PX + 2 * PAD;
const X = scaleLinear([0, FW], [(W - FW * PX) / 2, (W + FW * PX) / 2]);
const Y = scaleLinear([0, FH], [PAD + FH * PX, PAD]);
const ROBOT = { x: 0.7, y: 1.1, theta: 0 };
const V = 0.5;

export function PursuitGeometry() {
  const [t, setT] = useState({ x: 2.3, y: 1.9 });
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();
  const drag = useSvgDrag(svg, (p) => {
    const x = clamp(X.invert(p.x), 0.05, FW - 0.05);
    const y = clamp(Y.invert(p.y), 0.05, FH - 0.05);
    if (Math.hypot(x - ROBOT.x, y - ROBOT.y) > 0.25) setT({ x, y });
  });

  const { alpha, Ld, kappa } = pursuit(ROBOT, t);
  const straight = Math.abs(kappa) < 1e-4;
  const S = straight ? Ld : (2 * alpha) / kappa; // arc length from the robot to the point
  const arc = Array.from({ length: 81 }, (_, i) => {
    const s = (i / 80) * S;
    const x = straight ? s : Math.sin(kappa * s) / kappa;
    const y = straight ? 0 : (1 - Math.cos(kappa * s)) / kappa;
    return { x: X(ROBOT.x + x), y: Y(ROBOT.y + y) };
  });
  const R = straight ? Infinity : 1 / kappa;
  const centre = { x: X(ROBOT.x), y: Y(ROBOT.y + R) };
  const rx = X(ROBOT.x);
  const ry = Y(ROBOT.y);
  const tx = X(t.x);
  const ty = Y(t.y);
  // α marker
  const ar = 46;
  const aEnd = { x: rx + Math.cos(alpha) * ar, y: ry - Math.sin(alpha) * ar };
  const large = Math.abs(alpha) > Math.PI ? 1 : 0;
  const sweep = alpha >= 0 ? 0 : 1;
  const mida = alpha / 2;

  return (
    <VizFrame
      title="The arc through the lookahead point"
      hint="Drag the blue point"
      readouts={
        <>
          <Readout label="L" value={`${Ld.toFixed(2)} m`} color={C.a} />
          <Readout label="α" value={`${deg(alpha).toFixed(0)}°`} color={C.signal} />
          <Readout label="κ = 2 sin α / L" value={`${kappa.toFixed(2)} per m`} color={C.signal} />
          <Readout label="turn radius" value={straight || Math.abs(R) > 99 ? "straight" : `${Math.abs(R).toFixed(2)} m`} color={C.ink} />
          <Readout label={`ω at ${V} m/s`} value={`${(V * kappa).toFixed(2)} rad/s`} color={C.gradInk} big />
        </>
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none" role="img" aria-label="A robot, a lookahead point, and the circular arc that joins them">
        <defs>
          <clipPath id={`${ids.hatch}-clip`}>
            <rect x={X(0)} y={Y(FH)} width={FW * PX} height={FH * PX} />
          </clipPath>
        </defs>
        <rect x={X(0)} y={Y(FH)} width={FW * PX} height={FH * PX} fill={C.surface} stroke={C.line} />
        <g clipPath={`url(#${ids.hatch}-clip)`}>
          {/* grid every 0.5 m */}
          {Array.from({ length: 10 }, (_, i) => (
            <line key={`gx${i}`} x1={X(i * 0.5)} x2={X(i * 0.5)} y1={Y(0)} y2={Y(FH)} stroke={C.line} strokeWidth={0.6} />
          ))}
          {Array.from({ length: 6 }, (_, i) => (
            <line key={`gy${i}`} y1={Y(i * 0.5)} y2={Y(i * 0.5)} x1={X(0)} x2={X(FW)} stroke={C.line} strokeWidth={0.6} />
          ))}
          {/* the circle the robot would drive round */}
          {!straight && Math.abs(R) < 30 && (
            <>
              <circle cx={centre.x} cy={centre.y} r={Math.abs(R) * PX} fill="none" stroke={C.signal} strokeWidth={1} strokeDasharray="3 5" opacity={0.6} />
              <line x1={centre.x} y1={centre.y} x2={rx} y2={ry} stroke={C.ink3} strokeWidth={1} strokeDasharray="2 4" />
              <line x1={centre.x} y1={centre.y} x2={tx} y2={ty} stroke={C.ink3} strokeWidth={1} strokeDasharray="2 4" />
              <path d={`M${centre.x - 6} ${centre.y}h12M${centre.x} ${centre.y - 6}v12`} stroke={C.signal} strokeWidth={2} />
            </>
          )}
          {/* heading and chord */}
          <line x1={rx} y1={ry} x2={X(FW)} y2={ry} stroke={C.ink3} strokeDasharray="4 4" />
          <line x1={rx} y1={ry} x2={tx} y2={ty} stroke={C.a} strokeWidth={1.4} strokeDasharray="5 4" />
          <path d={polyline(arc)} fill="none" stroke={C.signal} strokeWidth={3} strokeLinecap="round" />
        </g>
        {!straight && Math.abs(R) < 30 && centre.y > Y(FH) + 8 && centre.y < Y(0) - 8 && (
          <Label x={centre.x + 10} y={centre.y + 4} anchor="start" color={C.signal} size={11}>
            centre of the turn
          </Label>
        )}
        <path d={`M${rx + ar} ${ry} A${ar} ${ar} 0 ${large} ${sweep} ${aEnd.x} ${aEnd.y}`} fill="none" stroke={C.signal} strokeWidth={1.6} />
        <Label x={rx + Math.cos(mida) * (ar + 14)} y={ry - Math.sin(mida) * (ar + 14) + 4} color={C.signal} weight={600} size={13}>
          α
        </Label>
        <Label x={(rx + tx) / 2} y={(ry + ty) / 2 - 8} color={C.a} weight={600} size={13}>
          L
        </Label>
        <RobotGlyph x={rx} y={ry} theta={0} r={15} />
        <g {...drag.handlers}>
          <circle cx={tx} cy={ty} r={20} fill="transparent" />
          <GoalTarget x={tx} y={ty} r={drag.dragging ? 11 : 9} />
        </g>
        <Label x={tx} y={ty - 17} color={C.a} size={11}>
          lookahead point
        </Label>
      </svg>
    </VizFrame>
  );
}
