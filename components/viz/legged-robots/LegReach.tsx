"use client";

import { useRef, useState } from "react";
import { HatchDefs, Label, Readout, VizFrame, clamp, scaleLinear, useSvgDrag, useReadableFontSize, useSvgIds } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { legIK, rnd, type XY } from "./legged";
import { SideLeg, pathD } from "./parts";

/**
 * One leg of a walking robot, seen from the side. It's a two-link arm hanging from the hip:
 * drag the foot and inverse kinematics finds the knee. The ground it can reach is highlighted.
 */

const W = 560;
const H = 270;
const PX = 400; // pixels per metre, the same on x and y
const X = scaleLinear([-0.62, -0.62 + W / PX], [0, W]);
const Y = scaleLinear([-0.1, -0.1 + H / PX], [H, 0]);
const L1 = 0.22;
const L2 = 0.22;
const HIP = { x: 0, y: 0.36 };
const STEP = { x: 0.2, h: 0.12 };
const ground = (x: number) => (x < STEP.x ? 0 : STEP.h);
const DEG = 180 / Math.PI;

/** Stretches of ground within reach of the hip, as [x0, x1, height]. */
function reachable(): [number, number, number][] {
  const out: [number, number, number][] = [];
  const R = L1 + L2;
  for (const [a, b, h] of [
    [-1, STEP.x, 0],
    [STEP.x, 1, STEP.h],
  ] as [number, number, number][]) {
    const dy = HIP.y - h;
    if (dy > R) continue;
    const half = Math.sqrt(R * R - dy * dy);
    const lo = Math.max(a, HIP.x - half);
    const hi = Math.min(b, HIP.x + half);
    if (hi > lo) out.push([lo, hi, h]);
  }
  return out;
}
const REACH = reachable();

export function LegReach() {
  const [target, setTarget] = useState<XY>({ x: 0.12, y: 0 });
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 18);
  const drag = useSvgDrag(svg, (p) => {
    const x = clamp(X.invert(p.x), -0.6, 0.75);
    const y = Math.max(ground(x), clamp(Y.invert(p.y), -0.1, 0.55));
    setTarget({ x, y: Math.abs(y - ground(x)) < 0.012 ? ground(x) : y });
  });

  const ik = legIK(HIP, target, L1, L2, true);
  const onGround = Math.abs(target.y - ground(target.x)) < 1e-9;
  const hipAngle = (ik.thigh + Math.PI / 2) * DEG; // thigh angle from straight down, + = forward
  const bend = ik.kneeBend * DEG;

  const hipP = { x: X(HIP.x), y: Y(HIP.y) };
  const kneeP = { x: X(ik.knee.x), y: Y(ik.knee.y) };
  const footP = { x: X(ik.foot.x), y: Y(ik.foot.y) };
  const tgtP = { x: X(target.x), y: Y(target.y) };
  const R = (L1 + L2) * PX;

  return (
    <VizFrame
      title="A leg is an arm"
      hint="Drag the foot"
      readouts={
        <>
          <Readout label="hip to foot" value={`${(ik.distance * 100).toFixed(0)} cm of ${((L1 + L2) * 100).toFixed(0)} cm`} color={ik.reached ? C.ink : C.b} />
          <Readout label="thigh swings" value={`${hipAngle >= 0 ? "+" : "−"}${Math.abs(hipAngle).toFixed(0)}°`} />
          <Readout label="knee bends" value={`${bend.toFixed(0)}°`} />
          <Readout
            label="foot"
            value={!ik.reached ? "out of reach" : onGround ? "on a foothold" : "in the air"}
            color={!ik.reached ? C.b : onGround ? C.good : C.ink3}
          />
        </>
      }
      caption="The hip is fixed to the robot's body. Two links, a thigh and a shin, put the foot anywhere inside the dashed circle. The ground the foot can reach is marked in blue: those are this leg's possible footholds."
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-link robot leg placing its foot with inverse kinematics">
          <g ref={fsRef} />
        <HatchDefs id={ids.hatch} />
        {/* ground */}
        <path
          d={pathD([
            { x: 0, y: Y(0) },
            { x: X(STEP.x), y: Y(0) },
            { x: X(STEP.x), y: Y(STEP.h) },
            { x: W, y: Y(STEP.h) },
            { x: W, y: H },
            { x: 0, y: H },
          ], true)}
          fill={C.surface2}
        />
        <path
          d={pathD([
            { x: 0, y: Y(0) },
            { x: X(STEP.x), y: Y(0) },
            { x: X(STEP.x), y: Y(STEP.h) },
            { x: W, y: Y(STEP.h) },
            { x: W, y: H },
            { x: 0, y: H },
          ], true)}
          fill={`url(#${ids.hatch})`}
          stroke={C.ink2}
          strokeWidth={1.6}
        />
        {/* reachable ground */}
        {REACH.map(([a, b, h], i) => (
          <line key={i} x1={rnd(X(a))} x2={rnd(X(b))} y1={rnd(Y(h) - 2)} y2={rnd(Y(h) - 2)} stroke={C.a} strokeWidth={5} strokeLinecap="round" />
        ))}
        {/* reach circle */}
        <circle cx={hipP.x} cy={hipP.y} r={R} fill={mix(C.a, 0.04, "transparent")} stroke={C.lineStrong} strokeWidth={1.4} strokeDasharray="5 5" />
        {/* the body the hip belongs to */}
        <rect x={rnd(hipP.x - 210)} y={rnd(hipP.y - 30)} width={250} height={34} rx={10} fill={C.surface} stroke={C.ink} strokeWidth={2.2} />
        <Label x={hipP.x - 196} y={hipP.y - 9} anchor="start" color={C.ink3} size={fs}>
          body
        </Label>

        {!ik.reached && <line x1={footP.x} y1={footP.y} x2={tgtP.x} y2={tgtP.y} stroke={C.b} strokeWidth={1.6} strokeDasharray="3 4" />}
        <SideLeg hip={hipP} knee={kneeP} foot={footP} width={8} footColor={C.signal} />
        <Label x={hipP.x + 16} y={hipP.y + 22} anchor="start" color={C.ink2} size={fs}>
          hip
        </Label>
        <Label x={kneeP.x - 14} y={kneeP.y + 4} anchor="end" color={C.ink2} size={fs}>
          knee
        </Label>
        {/* drag handle */}
        <g {...drag.handlers}>
          <circle cx={rnd(tgtP.x)} cy={rnd(tgtP.y)} r={22} fill="transparent" />
          <circle cx={rnd(tgtP.x)} cy={rnd(tgtP.y)} r={12} fill="none" stroke={ik.reached ? C.signal : C.b} strokeWidth={2} strokeDasharray="4 3" />
        </g>
      </svg>
    </VizFrame>
  );
}
