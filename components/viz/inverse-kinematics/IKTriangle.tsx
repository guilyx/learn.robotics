"use client";

import { useRef, useState } from "react";
import { HatchDefs, Label, Readout, Segmented, VizFrame, clamp, useSvgDrag, useSvgIds } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { arcPath, ArmBase, ArmChain, Grid, rnd, TargetMark } from "./ArmParts";
import { L1, L2, REACH_IN, REACH_OUT, closestPose, cosElbow, fk2, fmt, fmtDeg, ik2, wrap } from "./ik";

/**
 * The triangle inside a two-link arm: shoulder, elbow and hand. Two sides are the links, the
 * third is the distance to the target. Drag the target and read the angles off the triangle.
 */

const W = 560;
const H = 400;
const PX = 155;
const OX = 160;
const OY = 250;
const toX = (x: number) => rnd(OX + x * PX);
const toY = (y: number) => rnd(OY - y * PX);
const SNAP = 0.03;
type P = { x: number; y: number };

export function IKTriangle({ focus = "elbow", x0 = 1.2, y0 = 0.5 }: { focus?: "elbow" | "shoulder"; x0?: number; y0?: number }) {
  const [target, setTarget] = useState({ x: Number(x0), y: Number(y0) });
  const [elbowUp, setElbowUp] = useState(true);
  const [show, setShow] = useState<"elbow" | "shoulder">(focus === "shoulder" ? "shoulder" : "elbow");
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
  const c = cosElbow(target.x, target.y);
  const sol = ik2(target.x, target.y, elbowUp);
  const pose = sol ?? closestPose(target.x, target.y);
  const { elbow, hand } = fk2(pose.t1, pose.t2);
  const S: P = { x: OX, y: OY };
  const E: P = { x: toX(elbow.x), y: toY(elbow.y) };
  const Hd: P = { x: toX(hand.x), y: toY(hand.y) };
  const T: P = { x: toX(target.x), y: toY(target.y) };

  // Put each side's label on the outside of the triangle.
  const G = { x: (S.x + E.x + T.x) / 3, y: (S.y + E.y + T.y) / 3 };
  const sideLabel = (a: P, b: P, text: string, color: string, flip = 1, at = 0.5) => {
    const m = { x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at };
    // the side's normal, pointing away from the middle of the triangle
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let nx = -(b.y - a.y) / len;
    let ny = (b.x - a.x) / len;
    const away = nx * (m.x - G.x) + ny * (m.y - G.y);
    const sgn = Math.abs(away) > 2 ? Math.sign(away) : flip;
    nx *= sgn;
    ny *= sgn;
    const anchor = nx < -0.35 ? "end" : nx > 0.35 ? "start" : "middle";
    return (
      <Label x={rnd(m.x + nx * 12)} y={rnd(m.y + ny * 14 + 4)} anchor={anchor} color={color} weight={600} size={12} mono>
        {text}
      </Label>
    );
  };

  const phi = Math.atan2(target.y, target.x);
  const t1 = wrap(pose.t1);
  const t2 = pose.t2;
  const beta = wrap(phi - t1);
  const arc = (cx: number, cy: number, rad: number, a0: number, a1: number, color: string, label: string, w = 1.8, at = 0.5) => {
    const d = wrap(a1 - a0);
    if (Math.abs(d) < 0.02) return null;
    const mid = a0 + d * at;
    return (
      <g>
        <path d={arcPath(cx, cy, rad, a0, a0 + d)} fill="none" stroke={color} strokeWidth={w} />
        <Label x={rnd(cx + Math.cos(mid) * (rad + 13))} y={rnd(cy - Math.sin(mid) * (rad + 13) + 4)} color={color} weight={600} size={12}>
          {label}
        </Label>
      </g>
    );
  };

  const ang = (a: number) => fmtDeg(a, 1);

  return (
    <VizFrame
      title="The triangle inside the arm"
      hint="Drag the blue target"
      readouts={
        show === "elbow" ? (
          <>
            <Readout label="r" value={`${r.toFixed(2)} m`} color={C.a} />
            <Readout label="cos θ2" value={fmt(c, 3)} color={sol ? C.ink : C.b} />
            <Readout label="θ2" value={sol ? ang(t2) : "no angle has that cosine"} color={sol ? C.signal : C.b} big />
          </>
        ) : (
          <>
            <Readout label="φ" value={ang(phi)} color={C.a} />
            <Readout label="β" value={sol ? ang(beta) : "–"} color={C.ink2} />
            <Readout label="θ1 = φ − β" value={sol ? ang(t1) : "out of reach"} color={sol ? C.signal : C.b} big />
          </>
        )
      }
      controls={
        <>
          <Segmented
            label="Show"
            options={[
              { value: "elbow", label: "Elbow angle" },
              { value: "shoulder", label: "Shoulder angle" },
            ]}
            value={show}
            onChange={setShow}
          />
          <Segmented
            label="Solution"
            options={[
              { value: "up", label: "Elbow up" },
              { value: "down", label: "Elbow down" },
            ]}
            value={elbowUp ? "up" : "down"}
            onChange={(v) => setElbowUp(v === "up")}
          />
        </>
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="The triangle formed by the shoulder, elbow and hand of a two-link arm, with its sides and angles">
        <HatchDefs id={ids.hatch} />
        <Grid W={W} H={H} ox={OX} oy={OY} step={PX / 2} />

        {sol && <path d={`M${S.x} ${S.y} L${E.x} ${E.y} L${T.x} ${T.y} Z`} fill={mix(C.signal, 0.1)} />}
        {/* the third side: shoulder to target */}
        <line x1={S.x} y1={S.y} x2={T.x} y2={T.y} stroke={C.a} strokeWidth={2} strokeDasharray="6 5" />

        {show === "shoulder" && (
          <>
            <line x1={S.x} y1={S.y} x2={S.x + 92} y2={S.y} stroke={C.axisX} strokeWidth={1.6} strokeDasharray="3 4" />
            <Label x={S.x + 100} y={S.y + 4} anchor="start" color={C.axisX} weight={600} size={12} mono>
              x
            </Label>
          </>
        )}
        {show === "elbow" && sol && (
          <line
            x1={E.x}
            y1={E.y}
            x2={rnd(E.x + Math.cos(t1) * 52)}
            y2={rnd(E.y - Math.sin(t1) * 52)}
            stroke={C.ink3}
            strokeWidth={1.6}
            strokeDasharray="3 4"
          />
        )}

        {!sol && <line x1={Hd.x} y1={Hd.y} x2={T.x} y2={T.y} stroke={C.b} strokeWidth={2.2} strokeDasharray="3 4" />}
        <ArmBase x={OX} y={OY} hatchId={ids.hatch} />
        <ArmChain pts={[S, E, Hd]} variant={sol ? "solid" : "ghost"} />

        {/* side lengths */}
        {sideLabel(S, E, `L1 = ${L1.toFixed(1)}`, C.ink, elbowUp ? 1 : -1)}
        {sideLabel(E, Hd, `L2 = ${L2.toFixed(1)}`, C.ink, elbowUp ? 1 : -1, 0.66)}
        {sideLabel(S, T, `r = ${r.toFixed(2)}`, C.a, elbowUp ? -1 : 1)}

        {/* angles */}
        {sol && show === "elbow" && (
          <>
            {arc(E.x, E.y, 22, t1 + Math.PI, t1 + t2, C.ink2, "γ")}
            {arc(E.x, E.y, 32, t1, t1 + t2, C.signal, "θ2", 2.4)}
          </>
        )}
        {sol && show === "shoulder" && (
          <>
            {arc(S.x, S.y, 34, t1, phi, C.ink2, "β")}
            {arc(S.x, S.y, 58, 0, phi, C.a, "φ")}
            {arc(S.x, S.y, 80, 0, t1, C.signal, "θ1", 2.4, 0.75)}
          </>
        )}

        {!sol && (
          <Label x={T.x} y={T.y + (T.y > H - 60 ? -24 : 32)} color={C.b} weight={600}>
            {r > REACH_OUT ? "too far: the triangle can't close" : "too close: the triangle can't close"}
          </Label>
        )}

        <g {...drag.handlers}>
          <circle cx={T.x} cy={T.y} r={22} fill="transparent" />
          <TargetMark x={T.x} y={T.y} active={drag.dragging} />
        </g>
      </svg>
    </VizFrame>
  );
}
