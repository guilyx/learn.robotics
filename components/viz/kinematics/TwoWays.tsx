"use client";

import { useRef, useState } from "react";
import { Arrow, HatchDefs, Label, Legend, Readout, Segmented, VizFrame, scaleLinear, useSvgDrag, useSvgIds } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { deg } from "@/lib/sim";
import { fk2, ik2, type IkSolution } from "./kin";
import { ArmBase, ArmLink, GrabZone, Hand, RevoluteJoint } from "./parts";

/**
 * Drag the target. Inside the ring the arm can reach it two ways (elbow up or elbow down);
 * on the edges only one way; outside, not at all. With `nudge`, yellow arrows show where the
 * hand goes if you turn each joint a little: fully stretched, they point the same way.
 */

const W = 560;
const PX = 96;
const H = 372;
const L1 = 1.0;
const L2 = 0.6;
const X = scaleLinear([0, 1], [W / 2, W / 2 + PX]);
const Y = scaleLinear([0, 1], [H / 2 + 6, H / 2 + 6 - PX]);
const R_OUT = L1 + L2;
const R_IN = Math.abs(L1 - L2);
const SNAP = 0.035;
const NUDGE = 0.5; // radians of joint turn the arrows show (scaled up so they're visible)

type Status = ReturnType<typeof ik2>["status"];

const STATUS_TEXT: Record<Status, string> = {
  two: "2: elbow up or elbow down",
  stretched: "1: fully stretched",
  folded: "1: fully folded",
  far: "0: too far",
  near: "0: too close",
};

export function TwoWays({ nudge = false, x0 = 1.05, y0 = 0.7 }: { nudge?: boolean | string; x0?: number; y0?: number }) {
  const showNudge = nudge === true || nudge === "true";
  const [target, setTarget] = useState({ x: Number(x0), y: Number(y0) });
  const [which, setWhich] = useState<"up" | "down">("up");
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();

  const drag = useSvgDrag(svg, (p) => {
    let x = X.invert(p.x);
    let y = Y.invert(p.y);
    const r = Math.hypot(x, y);
    // snap onto the edges of the ring, so the one-solution poses are easy to find
    for (const edge of [R_OUT, R_IN]) {
      if (Math.abs(r - edge) < SNAP && r > 1e-6) {
        x = (x / r) * edge;
        y = (y / r) * edge;
      }
    }
    setTarget({ x, y });
  });

  const res = ik2(target.x, target.y, L1, L2, 1e-6);
  const ok = res.status !== "far" && res.status !== "near";
  // name the two solutions by where the elbow ends up
  const named = res.solutions.map((q) => ({ ...q, ey: fk2(q.t1, q.t2, L1, L2).elbow.y }));
  const sols: (IkSolution & { name: string })[] =
    named.length === 2
      ? named
          .sort((p, q) => q.ey - p.ey)
          .map((q, i) => ({ t1: q.t1, t2: q.t2, name: i === 0 ? "elbow up" : "elbow down" }))
      : [{ ...res.solutions[0], name: "" }];
  const main = sols.length === 2 && which === "down" ? sols[1] : sols[0];
  const other = sols.length === 2 ? (which === "down" ? sols[0] : sols[1]) : null;
  const P = (p: { x: number; y: number }) => ({ x: X(p.x), y: Y(p.y) });
  const S = P({ x: 0, y: 0 });
  const T = P(target);

  const arm = fk2(main.t1, main.t2, L1, L2);
  const E = P(arm.elbow);
  const Hh = P(arm.hand);

  // where the hand moves if each joint turns a little (counter-clockwise)
  const vs = { x: -arm.hand.y * NUDGE, y: arm.hand.x * NUDGE };
  const ve = { x: -(arm.hand.y - arm.elbow.y) * NUDGE, y: (arm.hand.x - arm.elbow.x) * NUDGE };
  const cross = vs.x * ve.y - vs.y * ve.x;
  const between = deg(Math.atan2(Math.abs(cross), vs.x * ve.x + vs.y * ve.y));
  const stuck = between < 1 || between > 179;

  const ring = `M${X(R_OUT)} ${Y(0)} A${R_OUT * PX} ${R_OUT * PX} 0 1 0 ${X(-R_OUT)} ${Y(0)} A${R_OUT * PX} ${R_OUT * PX} 0 1 0 ${X(R_OUT)} ${Y(0)} Z M${X(R_IN)} ${Y(0)} A${R_IN * PX} ${R_IN * PX} 0 1 1 ${X(-R_IN)} ${Y(0)} A${R_IN * PX} ${R_IN * PX} 0 1 1 ${X(R_IN)} ${Y(0)} Z`;

  return (
    <VizFrame
      title={showNudge ? "Which ways can the hand move?" : "Two ways to get there"}
      hint={showNudge ? "Drag the hand towards the edge of the ring" : "Drag the blue target"}
      readouts={
        showNudge ? (
          <>
            <Readout label="angle between the arrows" value={`${between.toFixed(0)}°`} color={stuck ? C.b : C.ink} />
            <Readout label="the hand can move" value={stuck ? "only sideways" : "in any direction"} color={stuck ? C.b : C.good} big />
          </>
        ) : (
          <>
            <Readout label="ways to reach it" value={STATUS_TEXT[res.status]} color={ok ? C.ink : C.b} big />
            {!ok && <Readout label="out of reach by" value={`${(Math.abs(res.r - (res.status === "far" ? R_OUT : R_IN)) * 100).toFixed(0)} cm`} color={C.b} />}
          </>
        )
      }
      controls={
        showNudge ? (
          <Segmented
            label="Show the arm"
            options={[
              { value: "up", label: "Elbow up" },
              { value: "down", label: "Elbow down" },
            ]}
            value={which}
            onChange={setWhich}
          />
        ) : undefined
      }
      caption={
        <Legend
          items={
            showNudge
              ? [
                  { color: C.grad, label: "where the hand goes if a joint turns a little", shape: "line" },
                  { color: mix(C.signal, 0.35), label: "the workspace" },
                ]
              : [
                  { color: C.ink, label: "one way", shape: "line" },
                  { color: C.ink3, label: "the other way", shape: "line" },
                  { color: mix(C.signal, 0.35), label: "the workspace" },
                ]
          }
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-link arm reaching a target, showing every way it can do it">
        <HatchDefs id={ids.hatch} />
        <path d={ring} fill={mix(C.signal, 0.07)} fillRule="evenodd" />
        <circle cx={S.x} cy={S.y} r={R_OUT * PX} fill="none" stroke={mix(C.signal, 0.45)} strokeWidth={1.2} />
        <circle cx={S.x} cy={S.y} r={R_IN * PX} fill="none" stroke={mix(C.signal, 0.45)} strokeWidth={1.2} />

        {!showNudge && other && (
          <>
            <ArmLink a={S} b={P(fk2(other.t1, other.t2, L1, L2).elbow)} ghost />
            <ArmLink a={P(fk2(other.t1, other.t2, L1, L2).elbow)} b={P(fk2(other.t1, other.t2, L1, L2).hand)} ghost />
            <RevoluteJoint {...P(fk2(other.t1, other.t2, L1, L2).elbow)} r={6} ghost />
            <Label {...labelAt(P(fk2(other.t1, other.t2, L1, L2).elbow), S)} color={C.ink3} size={12}>
              {other.name}
            </Label>
          </>
        )}

        <ArmBase x={S.x} y={S.y + 8} hatchId={ids.hatch} />
        <ArmLink a={S} b={E} />
        <ArmLink a={E} b={Hh} />
        <RevoluteJoint x={S.x} y={S.y} />
        <RevoluteJoint x={E.x} y={E.y} />
        {!showNudge && main.name && (
          <Label {...labelAt(E, S)} color={C.ink} size={12} weight={600}>
            {main.name}
          </Label>
        )}

        {!showNudge && !ok && <line x1={Hh.x} y1={Hh.y} x2={T.x} y2={T.y} stroke={C.b} strokeWidth={2} strokeDasharray="4 4" />}

        {showNudge && (
          <>
            <Arrow from={Hh} to={{ x: Hh.x + vs.x * PX, y: Hh.y - vs.y * PX }} color={C.grad} width={3} head={10} />
            <Arrow from={Hh} to={{ x: Hh.x + ve.x * PX, y: Hh.y - ve.y * PX }} color={C.grad} width={3} head={10} />
            <Label {...beyond(Hh, vs, ve, arm.hand)} color={C.gradInk} size={12} weight={600}>
              shoulder
            </Label>
            <Label {...beyond(Hh, ve, vs, arm.hand)} color={C.gradInk} size={12} weight={600}>
              elbow
            </Label>
          </>
        )}

        {showNudge ? (
          <g {...drag.handlers}>
            <GrabZone x={Hh.x} y={Hh.y} r={22} />
            <Hand x={Hh.x} y={Hh.y} r={drag.dragging ? 9 : 7.5} />
          </g>
        ) : (
          <>
            <Hand x={Hh.x} y={Hh.y} r={6.5} />
            <g {...drag.handlers}>
              <GrabZone x={T.x} y={T.y} r={22} />
              <circle cx={T.x} cy={T.y} r={drag.dragging ? 13 : 11} fill="none" stroke={C.a} strokeWidth={2.2} />
              <line x1={T.x - 16} x2={T.x + 16} y1={T.y} y2={T.y} stroke={C.a} strokeWidth={1.5} />
              <line x1={T.x} x2={T.x} y1={T.y - 16} y2={T.y + 16} stroke={C.a} strokeWidth={1.5} />
            </g>
          </>
        )}
      </svg>
    </VizFrame>
  );
}

/**
 * Where to label a hand-velocity arrow `v` (world metres per unit joint turn): just past its tip,
 * nudged to the side away from the `other` arrow (or away from the shoulder when they're parallel).
 */
function beyond(h: { x: number; y: number }, v: { x: number; y: number }, other: { x: number; y: number }, hand: { x: number; y: number }) {
  const len = Math.hypot(v.x, v.y) || 1;
  const ux = v.x / len;
  const uy = -v.y / len; // SVG y is down
  let px = -uy;
  let py = ux;
  const ox = other.x;
  const oy = -other.y;
  const crossish = Math.abs(ux * oy - uy * ox) / (Math.hypot(ox, oy) || 1);
  const away = crossish > 0.2 ? -(px * ox + py * oy) : px * hand.x - py * hand.y;
  if (away < 0) {
    px = -px;
    py = -py;
  }
  const x = h.x + v.x * PX + ux * 10 + px * 14;
  const y = h.y - v.y * PX + uy * 10 + py * 14 + 4;
  const anchor: "start" | "middle" | "end" = ux + px * 0.6 > 0.35 ? "start" : ux + px * 0.6 < -0.35 ? "end" : "middle";
  return { x: Math.min(W - 10, Math.max(10, x)), y: Math.min(H - 6, Math.max(14, y)), anchor };
}

/** Put a label just outside an elbow, away from the shoulder. */
function labelAt(e: { x: number; y: number }, s: { x: number; y: number }) {
  const dx = e.x - s.x;
  const dy = e.y - s.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: e.x + (dx / d) * 36, y: e.y + (dy / d) * 36 + 4 };
}
