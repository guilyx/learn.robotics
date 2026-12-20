"use client";

import { useRef, useState } from "react";
import { Label, Legend, Readout, Segmented, VizFrame, clamp, useSvgDrag, useSvgIds, HatchDefs } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { ArmBase, ArmChain, Grid, rnd, TargetMark, Workspace } from "./ArmParts";
import { L1, L2, REACH_IN, REACH_OUT, closestPose, fk2, fmtDeg, ik2 } from "./ik";

/**
 * Drag the target. Inside the shaded ring there are two ways to reach it (elbow up and elbow
 * down), exactly on its edge one, and outside it none.
 */

const W = 560;
const H = 380;
const PX = 105; // pixels per metre, both axes
const OX = W / 2;
const OY = H / 2;
const toX = (x: number) => rnd(OX + x * PX);
const toY = (y: number) => rnd(OY - y * PX);
const SNAP = 0.03; // m: targets this close to an edge snap onto it, so "one answer" is easy to find

export function IKSolutions({ x0 = 1.2, y0 = 0.5 }: { x0?: number; y0?: number }) {
  const [target, setTarget] = useState({ x: Number(x0), y: Number(y0) });
  const [pick, setPick] = useState<"up" | "down">("up");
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

  const r = Math.hypot(target.x, target.y);
  const onEdge = Math.abs(r - REACH_OUT) < 1e-6 || Math.abs(r - REACH_IN) < 1e-6;
  const up = ik2(target.x, target.y, true);
  const down = ik2(target.x, target.y, false);
  const count = !up ? 0 : onEdge ? 1 : 2;
  const chosen = pick === "up" ? up : down;
  const other = pick === "up" ? down : up;

  const armPts = (s: { t1: number; t2: number }) => {
    const { elbow, hand } = fk2(s.t1, s.t2);
    return [
      { x: toX(0), y: toY(0) },
      { x: toX(elbow.x), y: toY(elbow.y) },
      { x: toX(hand.x), y: toY(hand.y) },
    ];
  };

  // Label each elbow on the side it bends to.
  const elbowLabel = (s: { t1: number; t2: number }, text: string, color: string) => {
    const { elbow } = fk2(s.t1, s.t2);
    const mx = target.x / 2;
    const my = target.y / 2;
    let dx = elbow.x - mx;
    let dy = elbow.y - my;
    const n = Math.hypot(dx, dy) || 1;
    dx /= n;
    dy /= n;
    return (
      <Label x={rnd(toX(elbow.x) + dx * 30)} y={rnd(toY(elbow.y) - dy * 22 + 4)} color={color} weight={600} size={12}>
        {text}
      </Label>
    );
  };

  const fallback = closestPose(target.x, target.y);
  const reach = fk2(fallback.t1, fallback.t2).hand;
  const tx = toX(target.x);
  const ty = toY(target.y);

  return (
    <VizFrame
      title="Two ways to reach"
      hint="Drag the blue target"
      readouts={
        <>
          <Readout label="distance to target" value={`${r.toFixed(2)} m`} color={C.a} />
          <Readout label="answers" value={count} color={count === 0 ? C.b : C.ink} big />
          {chosen && (
            <Readout
              label={count === 1 ? "the answer" : pick === "up" ? "elbow up" : "elbow down"}
              value={`θ1 ${fmtDeg(chosen.t1)} · θ2 ${fmtDeg(chosen.t2)}`}
              color={C.signal}
            />
          )}
        </>
      }
      controls={
        <Segmented
          label="Highlight"
          options={[
            { value: "up", label: "Elbow up" },
            { value: "down", label: "Elbow down" },
          ]}
          value={pick}
          onChange={setPick}
        />
      }
      caption={
        <Legend
          items={[
            { color: C.ink, label: "the highlighted answer", shape: "line" },
            { color: C.ink3, label: "the other answer", shape: "line" },
            { color: mix(C.ink, 0.18), label: `shaded ring: what the hand can reach (${REACH_IN.toFixed(1)}–${REACH_OUT.toFixed(1)} m)` },
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-link arm reaching for a target, showing both solutions">
        <HatchDefs id={ids.hatch} />
        <Grid W={W} H={H} ox={OX} oy={OY} step={PX / 2} />
        <Workspace cx={OX} cy={OY} rIn={REACH_IN * PX} rOut={REACH_OUT * PX} />

        {count === 2 && other && <ArmChain pts={armPts(other)} variant="ghost" />}
        {count === 0 && (
          <>
            <ArmChain pts={armPts(fallback)} variant="ghost" />
            <line x1={toX(reach.x)} y1={toY(reach.y)} x2={tx} y2={ty} stroke={C.b} strokeWidth={2} strokeDasharray="4 4" />
          </>
        )}
        <ArmBase x={OX} y={OY} hatchId={ids.hatch} />
        {chosen && <ArmChain pts={armPts(chosen)} />}

        {count === 2 && up && down && (
          <>
            {elbowLabel(pick === "up" ? down : up, pick === "up" ? "elbow down" : "elbow up", C.ink3)}
            {elbowLabel(chosen!, pick === "up" ? "elbow up" : "elbow down", C.ink)}
          </>
        )}
        {count === 1 && (
          <Label x={tx} y={ty + (ty > OY ? 34 : -24)} color={C.ink} weight={600}>
            {Math.abs(r - REACH_OUT) < 1e-6 ? "one answer: arm straight" : "one answer: arm folded"}
          </Label>
        )}
        {count === 0 && (
          <Label x={tx} y={ty + (ty > H - 50 ? -24 : 32)} color={C.b} weight={600}>
            out of reach
          </Label>
        )}

        <g {...drag.handlers}>
          <circle cx={tx} cy={ty} r={22} fill="transparent" />
          <TargetMark x={tx} y={ty} active={drag.dragging} />
        </g>
        <text x={12} y={H - 12} fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
          {`L1 = ${L1.toFixed(1)} m · L2 = ${L2.toFixed(1)} m · grid 0.5 m`}
        </text>
      </svg>
    </VizFrame>
  );
}
