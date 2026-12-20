"use client";

import { useRef, useState } from "react";
import {
  FrameAxes,
  HatchDefs,
  Label,
  Legend,
  Readout,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { wrapAngle } from "@/lib/sim";
import { DEG, fk2, pathD, type XY } from "./kin";
import { AngleArc, ArmBase, ArmLink, GrabZone, Hand, RevoluteJoint } from "./parts";

/**
 * Forward kinematics of a two-link arm. Set the shoulder angle θ1 and the elbow angle θ2
 * (measured from the line of the upper arm) with the sliders or by dragging the elbow and hand.
 * The hand's x and y update live. Turn on the trace to see the path the hand draws.
 */

const W = 560;
const PX = 100; // pixels per metre, the same on x and y
const H = 390;
const L1 = 1.0;
const L2 = 0.8;
const X = scaleLinear([-W / 2 / PX, W / 2 / PX], [0, W]);
const Y = scaleLinear([-H / 2 / PX, H / 2 / PX], [H, 0]);
const GRID = [-2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5];

const fmt = (v: number) => `${v >= 0 ? " " : "−"}${Math.abs(v).toFixed(2)} m`;

export function TwoLinkArm({ t1 = 30, t2 = 45, trace = false }: { t1?: number; t2?: number; trace?: boolean | string }) {
  const [q, setQ] = useState({ t1: Number(t1) * DEG, t2: Number(t2) * DEG });
  const [tracing, setTracing] = useState(trace === true || trace === "true");
  const [trail, setTrail] = useState<XY[]>([]);
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();

  const latest = useRef(q);

  /** Move to new joint angles; while tracing, record the hand path (filled in between big jumps). */
  const go = (n1: number, n2: number) => {
    const old = latest.current;
    latest.current = { t1: n1, t2: n2 };
    setQ(latest.current);
    if (!tracing) return;
    const d1 = wrapAngle(n1 - old.t1);
    const d2 = wrapAngle(n2 - old.t2);
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(d1), Math.abs(d2)) / (2 * DEG)));
    const add: XY[] = [];
    for (let i = 1; i <= steps; i++) add.push(fk2(old.t1 + (d1 * i) / steps, old.t2 + (d2 * i) / steps, L1, L2).hand);
    const first = fk2(old.t1, old.t2, L1, L2).hand;
    setTrail((tr) => {
      const next = [...(tr.length ? tr : [first]), ...add];
      return next.length > 4000 ? next.slice(-4000) : next;
    });
  };

  const elbowDrag = useSvgDrag(svg, (p) => {
    go(Math.atan2(Y.invert(p.y), X.invert(p.x)), latest.current.t2);
  });
  const handDrag = useSvgDrag(svg, (p) => {
    const cur = latest.current;
    const { elbow } = fk2(cur.t1, cur.t2, L1, L2);
    const a = Math.atan2(Y.invert(p.y) - elbow.y, X.invert(p.x) - elbow.x);
    go(cur.t1, wrapAngle(a - cur.t1));
  });

  const { elbow, hand, phi } = fk2(q.t1, q.t2, L1, L2);
  const S = { x: X(0), y: Y(0) };
  const E = { x: X(elbow.x), y: Y(elbow.y) };
  const Hh = { x: X(hand.x), y: Y(hand.y) };
  const ext = { x: E.x + Math.cos(q.t1) * 46, y: E.y - Math.sin(q.t1) * 46 };

  // projection labels sit on the axes, nudged away from the origin so they don't collide
  const xLabelY = hand.y >= 0 ? Y(0) + 32 : Y(0) - 22;
  const yLabelAnchor = hand.x >= 0 ? "end" : "start";

  return (
    <VizFrame
      title="Where is the hand?"
      hint="Drag the elbow or the hand · or use the sliders"
      readouts={
        <>
          <Readout label="elbow" value={`(${elbow.x.toFixed(2)}, ${elbow.y.toFixed(2)})`} color={C.ink2} />
          <Readout label="hand x" value={fmt(hand.x)} color={C.axisX} big />
          <Readout label="hand y" value={fmt(hand.y)} color={C.axisY} big />
        </>
      }
      controls={
        <>
          <Slider
            label="Shoulder angle θ₁"
            value={Math.round(q.t1 / DEG)}
            min={-180}
            max={180}
            step={1}
            onChange={(v) => go(v * DEG, latest.current.t2)}
            format={(v) => `${v.toFixed(0)}°`}
          />
          <Slider
            label="Elbow angle θ₂"
            value={Math.round(q.t2 / DEG)}
            min={-180}
            max={180}
            step={1}
            onChange={(v) => go(latest.current.t1, v * DEG)}
            format={(v) => `${v.toFixed(0)}°`}
          />
          <Segmented
            label="Trace the hand"
            options={[
              { value: "off", label: "Off" },
              { value: "on", label: "On" },
            ]}
            value={tracing ? "on" : "off"}
            onChange={(v) => {
              setTracing(v === "on");
              if (v === "off") setTrail([]);
            }}
          />
          <div className="flex items-end gap-2">
            <VizButton onClick={() => setTrail([])} disabled={!trail.length}>
              Clear trace
            </VizButton>
            <VizButton
              onClick={() => {
                setTrail([]);
                latest.current = { t1: Number(t1) * DEG, t2: Number(t2) * DEG };
                setQ(latest.current);
              }}
            >
              Reset
            </VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.ink, label: `upper arm ${L1} m, forearm ${L2} m`, shape: "line" },
            { color: C.signal, label: "joint angles and the hand" },
            ...(tracing ? [{ color: C.signal, label: "the hand's path", shape: "line" as const }] : []),
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-link arm with its joint angles and the hand's coordinates">
        <HatchDefs id={ids.hatch} />
        {GRID.map((g) => (
          <g key={g}>
            <line x1={X(g)} x2={X(g)} y1={0} y2={H} stroke={C.line} strokeWidth={g % 1 === 0 ? 1 : 0.5} />
            <line y1={Y(g)} y2={Y(g)} x1={0} x2={W} stroke={C.line} strokeWidth={g % 1 === 0 ? 1 : 0.5} />
          </g>
        ))}
        <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke={C.lineStrong} />
        <line x1={X(0)} x2={X(0)} y1={0} y2={H} stroke={C.lineStrong} />
        {[-2, -1, 1, 2].map((m) => (
          <g key={m} fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
            <text x={X(m)} y={Y(0) + 15} textAnchor="middle">
              {m}
            </text>
            {Math.abs(m) < 2 && (
              <text x={X(0) - 6} y={Y(m) + 4} textAnchor="end">
                {m}
              </text>
            )}
          </g>
        ))}

        {/* the hand's path */}
        {trail.length > 1 && <path d={pathD(trail, X, Y)} fill="none" stroke={C.signal} strokeWidth={2} opacity={0.75} />}

        {/* projections of the hand onto the axes */}
        <line x1={Hh.x} y1={Hh.y} x2={Hh.x} y2={Y(0)} stroke={C.axisX} strokeDasharray="3 4" strokeWidth={1.5} />
        <line x1={Hh.x} y1={Hh.y} x2={X(0)} y2={Hh.y} stroke={C.axisY} strokeDasharray="3 4" strokeWidth={1.5} />

        <ArmBase x={S.x} y={S.y + 8} hatchId={ids.hatch} />
        <FrameAxes x={S.x} y={S.y} length={40} />

        {/* reference lines for the angles: the x axis for θ1, the line of the upper arm for θ2 */}
        <line x1={E.x} y1={E.y} x2={ext.x} y2={ext.y} stroke={C.ink3} strokeDasharray="2 3" strokeWidth={1.5} />

        <ArmLink a={S} b={E} />
        <ArmLink a={E} b={Hh} />
        <AngleArc cx={S.x} cy={S.y} a0={0} a1={q.t1} r={30} label="θ₁" labelR={46} />
        <AngleArc cx={E.x} cy={E.y} a0={q.t1} a1={phi} r={30} label="θ₂" labelR={46} />
        <g {...elbowDrag.handlers}>
          <GrabZone x={E.x} y={E.y} r={20} />
          <RevoluteJoint x={E.x} y={E.y} r={elbowDrag.dragging ? 10 : 8} />
        </g>
        <RevoluteJoint x={S.x} y={S.y} />
        <g {...handDrag.handlers}>
          <GrabZone x={Hh.x} y={Hh.y} r={20} />
          <Hand x={Hh.x} y={Hh.y} r={handDrag.dragging ? 9 : 7.5} />
        </g>

        <Label x={Hh.x} y={xLabelY} color={C.axisX} weight={600} mono>
          {`x = ${hand.x.toFixed(2)}`}
        </Label>
        <Label x={X(0) + (hand.x >= 0 ? -8 : 8)} y={Hh.y - 6} anchor={yLabelAnchor} color={C.axisY} weight={600} mono>
          {`y = ${hand.y.toFixed(2)}`}
        </Label>
      </svg>
    </VizFrame>
  );
}
