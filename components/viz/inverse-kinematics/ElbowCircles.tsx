"use client";

import { useRef, useState } from "react";
import { HatchDefs, Label, Legend, Readout, VizFrame, clamp, useSvgDrag, useSvgIds } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { ArmBase, ArmChain, Grid, rnd, TargetMark } from "./ArmParts";
import { L1, L2, REACH_IN, REACH_OUT } from "./ik";

/**
 * Why there are two answers: the elbow must be L1 from the shoulder (orange circle) and L2 from
 * the target (blue circle). Two circles cross twice, touch once, or miss.
 */

const W = 560;
const H = 380;
const PX = 105;
const OX = 230;
const OY = H / 2;
const toX = (x: number) => rnd(OX + x * PX);
const toY = (y: number) => rnd(OY - y * PX);
const SNAP = 0.03;

/** Intersections of the circle |p| = L1 with the circle |p − t| = L2. */
function crossings(tx: number, ty: number) {
  const d = Math.hypot(tx, ty);
  if (d < 1e-9) return [];
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d); // distance from the shoulder to the chord
  const h2 = L1 * L1 - a * a;
  if (h2 < -1e-9) return [];
  const h = Math.sqrt(Math.max(0, h2));
  const ux = tx / d;
  const uy = ty / d;
  const mx = a * ux;
  const my = a * uy;
  if (h < 1e-6) return [{ x: mx, y: my }];
  return [
    { x: mx - h * uy, y: my + h * ux },
    { x: mx + h * uy, y: my - h * ux },
  ];
}

export function ElbowCircles({ x0 = 1.2, y0 = 0.5 }: { x0?: number; y0?: number }) {
  const [target, setTarget] = useState({ x: Number(x0), y: Number(y0) });
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();

  const drag = useSvgDrag(svg, (p) => {
    let x = (clamp(p.x, 12, W - 12) - OX) / PX;
    let y = (OY - clamp(p.y, 12, H - 12)) / PX;
    const r = Math.hypot(x, y);
    for (const edge of [REACH_OUT, REACH_IN]) {
      if (r > 1e-6 && Math.abs(r - edge) < SNAP) {
        x *= edge / r;
        y *= edge / r;
      }
    }
    setTarget({ x, y });
  });

  const pts = crossings(target.x, target.y);
  const tx = toX(target.x);
  const ty = toY(target.y);
  const n = pts.length;

  return (
    <VizFrame
      title="Where can the elbow go?"
      hint="Drag the blue target"
      readouts={
        <>
          <Readout label="circles cross at" value={n === 0 ? "no points" : n === 1 ? "1 point" : "2 points"} color={n === 0 ? C.b : C.ink} big />
          <Readout label="so the arm has" value={n === 0 ? "no answer" : n === 1 ? "1 answer" : "2 answers"} color={n === 0 ? C.b : C.signal} />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: `every spot link 1 can put the elbow (${L1.toFixed(1)} m from the shoulder)`, shape: "line" },
            { color: C.a, label: `every spot that leaves link 2 on the target (${L2.toFixed(1)} m from it)`, shape: "line" },
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Two circles whose crossing points are the possible elbow positions">
        <HatchDefs id={ids.hatch} />
        <Grid W={W} H={H} ox={OX} oy={OY} step={PX / 2} />

        <circle cx={OX} cy={OY} r={L1 * PX} fill="none" stroke={C.signal} strokeWidth={2} strokeDasharray="6 5" />
        <circle cx={tx} cy={ty} r={L2 * PX} fill="none" stroke={C.a} strokeWidth={2} strokeDasharray="6 5" />

        <ArmBase x={OX} y={OY} hatchId={ids.hatch} />
        {pts.map((e, i) => (
          <ArmChain
            key={i}
            pts={[
              { x: OX, y: OY },
              { x: toX(e.x), y: toY(e.y) },
              { x: tx, y: ty },
            ]}
            width={4.5}
          />
        ))}
        {pts.map((e, i) => (
          <circle key={`e${i}`} cx={toX(e.x)} cy={toY(e.y)} r={8} fill="none" stroke={C.ink} strokeWidth={2} />
        ))}

        {n === 0 && (
          <Label x={tx} y={ty + (ty > H - 60 ? -22 : 30)} color={C.b} weight={600}>
            {Math.hypot(target.x, target.y) > REACH_OUT ? "circles miss: too far" : "circles miss: too close"}
          </Label>
        )}
        {n === 1 && (
          <Label x={tx} y={ty + (ty > H - 60 ? -22 : 30)} color={C.ink} weight={600}>
            circles touch
          </Label>
        )}

        <g {...drag.handlers}>
          <circle cx={tx} cy={ty} r={22} fill="transparent" />
          <TargetMark x={tx} y={ty} active={drag.dragging} />
        </g>
      </svg>
    </VizFrame>
  );
}
