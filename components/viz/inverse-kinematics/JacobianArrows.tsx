"use client";

import { useRef, useState } from "react";
import { Arrow, HatchDefs, Label, Legend, Readout, Slider, VizFrame, useSvgDrag, useSvgIds } from "@/components/viz/kit";
import { C, mix, withAlpha } from "@/lib/palette";
import { ArmBase, ArmChain, Grid, rnd, rpt } from "./ArmParts";
import { L1, L2, deg, det2, fk2, fmt, fmtDeg, jac2, rad, velocityEllipse, wrap } from "./ik";

/**
 * The Jacobian, drawn. At the hand, one yellow arrow per joint: the hand's velocity when that
 * joint turns at 0.5 rad/s. Optionally, the ellipse of every hand velocity the joints can make
 * at that combined speed, which flattens into a line when the arm is straight or folded.
 */

const W = 560;
const H = 420;
const PX = 118;
const OX = 236;
const OY = 240;
const SPEED = 0.5; // rad/s per joint for the arrows
const toX = (x: number) => rnd(OX + x * PX);
const toY = (y: number) => rnd(OY - y * PX);

export function JacobianArrows({
  ellipse = false,
  showDet = false,
  initialTheta1 = 30,
  initialTheta2 = 60,
}: {
  ellipse?: boolean;
  showDet?: boolean;
  initialTheta1?: number;
  initialTheta2?: number;
}) {
  const [t1, setT1] = useState(rad(Number(initialTheta1)));
  const [t2, setT2] = useState(rad(Number(initialTheta2)));
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();

  const snap = (a: number) => {
    const w = wrap(a);
    for (const s of [0, Math.PI, -Math.PI]) if (Math.abs(w - s) < rad(2)) return s === -Math.PI ? Math.PI : s;
    return w;
  };
  const elbowDrag = useSvgDrag(svg, (p) => setT1(Math.atan2(OY - p.y, p.x - OX)));
  const handDrag = useSvgDrag(svg, (p) => {
    const { elbow } = fk2(t1, t2);
    setT2(snap(Math.atan2(OY - p.y - elbow.y * PX, p.x - OX - elbow.x * PX) - t1));
  });

  const { elbow, hand } = fk2(t1, t2);
  const J = jac2(t1, t2);
  const det = det2(J);
  const S = { x: OX, y: OY };
  const E = { x: toX(elbow.x), y: toY(elbow.y) };
  const Hd = { x: toX(hand.x), y: toY(hand.y) };
  const k = SPEED * PX; // px per (m/rad)
  const tip = (i: 0 | 1) => rpt({ x: Hd.x + J[0][i] * k, y: Hd.y - J[1][i] * k });
  const singular = Math.abs(det) < 0.01;
  const el = velocityEllipse(J);

  const arrowLabel = (i: 0 | 1, text: string) => {
    const t = tip(i);
    const dx = t.x - Hd.x;
    const dy = t.y - Hd.y;
    const n = Math.hypot(dx, dy);
    if (n < 3) return null;
    return (
      <Label x={rnd(t.x + (dx / n) * 16)} y={rnd(t.y + (dy / n) * 16 + 4)} color={C.gradInk} weight={600} size={12}>
        {text}
      </Label>
    );
  };

  return (
    <VizFrame
      title={ellipse ? "Which ways can the hand move?" : "Each joint pushes the hand"}
      hint="Drag the elbow or the hand"
      readouts={
        <>
          <Readout label="θ1" value={fmtDeg(wrap(t1))} color={C.signal} />
          <Readout label="θ2" value={fmtDeg(wrap(t2))} color={C.signal} />
          {showDet && (
            <Readout
              label="det J = L1 L2 sin θ2"
              value={singular ? `${Math.abs(det).toFixed(2)} (singular)` : fmt(det, 2)}
              color={singular ? C.b : C.ink}
              big
            />
          )}
        </>
      }
      controls={
        <>
          <Slider label="Shoulder θ1" value={Math.round(deg(wrap(t1)))} min={-180} max={180} step={1} onChange={(v) => setT1(rad(v))} format={(v) => `${fmt(v)}°`} />
          <Slider label="Elbow θ2" value={Math.round(deg(wrap(t2)))} min={-180} max={180} step={1} onChange={(v) => setT2(rad(v))} format={(v) => `${fmt(v)}°`} />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.grad, label: `hand velocity when one joint turns at ${SPEED} rad/s`, shape: "line" },
            ...(ellipse ? [{ color: mix(C.grad, 0.45), label: "every hand velocity at that combined joint speed" }] : []),
            { color: C.ink3, label: "joint-to-hand lines", shape: "line" as const },
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-link arm with arrows at the hand showing how each joint moves it">
        <HatchDefs id={ids.hatch} />
        <Grid W={W} H={H} ox={OX} oy={OY} step={PX / 2} />

        <line x1={S.x} y1={S.y} x2={Hd.x} y2={Hd.y} stroke={C.ink3} strokeWidth={1.4} strokeDasharray="3 4" />
        <line x1={E.x} y1={E.y} x2={Hd.x} y2={Hd.y} stroke={C.ink3} strokeWidth={1.4} strokeDasharray="3 4" />

        {ellipse && (
          <ellipse
            cx={Hd.x}
            cy={Hd.y}
            rx={rnd(Math.max(el.big * k, 0.8))}
            ry={rnd(Math.max(el.small * k, 0.8))}
            transform={`rotate(${rnd(-deg(el.angle))} ${Hd.x} ${Hd.y})`}
            fill={withAlpha(C.grad, 0.22)}
            stroke={C.grad}
            strokeWidth={1.6}
          />
        )}
        <ArmBase x={OX} y={OY} hatchId={ids.hatch} />
        <ArmChain pts={[S, E, Hd]} />
        <Arrow from={Hd} to={tip(0)} color={C.grad} width={3} head={10} />
        <Arrow from={Hd} to={tip(1)} color={C.grad} width={3} head={10} />
        {arrowLabel(0, "shoulder")}
        {arrowLabel(1, "elbow")}

        {/* handles */}
        <g {...elbowDrag.handlers}>
          <circle cx={E.x} cy={E.y} r={20} fill="transparent" />
          <circle cx={E.x} cy={E.y} r={elbowDrag.dragging ? 8 : 6.5} fill={C.surface} stroke={C.ink} strokeWidth={2.4} />
        </g>
        <g {...handDrag.handlers}>
          <circle cx={Hd.x} cy={Hd.y} r={20} fill="transparent" />
          <circle cx={Hd.x} cy={Hd.y} r={handDrag.dragging ? 8 : 6.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </g>

        {showDet && singular && (
          <Label x={W / 2} y={24} color={C.b} weight={600} size={13}>
            {Math.abs(wrap(t2)) < 1 ? "Straight arm: the hand can't move along it" : "Folded arm: the hand can't move along it"}
          </Label>
        )}
        <text x={12} y={H - 12} fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
          {`L1 = ${L1.toFixed(1)} m · L2 = ${L2.toFixed(1)} m · grid 0.5 m`}
        </text>
      </svg>
    </VizFrame>
  );
}
