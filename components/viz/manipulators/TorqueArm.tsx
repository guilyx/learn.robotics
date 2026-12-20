"use client";

import { useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Readout,
  Slider,
  VizFrame,
  clamp,
  scaleLinear,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { G, fk2, gravityTorques, ikElbowUp, rnd, type XY } from "./arm";
import { ArmChain, Pedestal, Weight } from "./parts";

/**
 * A two-link arm in a vertical plane holding a payload. Drag the hand; the bars show the torque
 * each motor needs just to hold the pose still, against its limit. Same arm as the lesson's code:
 * links 0.5 m and 0.4 m, 4 kg and 2.5 kg, motors good for 40 N·m (shoulder) and 15 N·m (elbow).
 */

const W = 560;
const H = 340;
const PX = 196;
const SX = 190; // shoulder in SVG
const SY = 184;
const X = scaleLinear([0, 1], [SX, SX + PX]);
const Y = scaleLinear([0, 1], [SY, SY - PX]);
const L1 = 0.5;
const L2 = 0.4;
const M1 = 4;
const M2 = 2.5;
const LIMIT = { shoulder: 40, elbow: 15 };
const FLOOR = -0.7;
const NPX = 0.62; // px per newton for weight arrows

const BAR_X = [418, 500];
const BAR_TOP = 56;
const BAR_BOT = 290;
const BAR_W = 34;

export function TorqueArm({ payload0 = 1 }: { payload0?: number }) {
  const [hand, setHand] = useState<XY>({ x: 0.62, y: 0.12 });
  const [payload, setPayload] = useState(Number(payload0));
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();

  const drag = useSvgDrag(svg, (p) => {
    let q = { x: X.invert(p.x), y: Math.max(FLOOR + 0.3, Y.invert(p.y)) };
    const r = Math.hypot(q.x, q.y);
    const rc = clamp(r, 0.14, L1 + L2 - 0.002);
    q = { x: (q.x / r) * rc, y: (q.y / r) * rc };
    setHand(q);
  });

  const q = ikElbowUp(hand.x, hand.y, L1, L2) ?? { t1: 0, t2: 0 };
  const arm = fk2(q.t1, q.t2, L1, L2);
  const tau = gravityTorques(q.t1, q.t2, M1, M2, L1, L2, payload);
  const s = { x: X(0), y: Y(0) };
  const e = { x: X(arm.elbow.x), y: Y(arm.elbow.y) };
  const h = { x: X(arm.hand.x), y: Y(arm.hand.y) };
  const c1 = { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 };
  const c2 = { x: (e.x + h.x) / 2, y: (e.y + h.y) / 2 };

  const box = 14 + payload * 5; // payload box size in px, grows with mass
  // label a link's weight on the side away from where the link slopes down, so it never sits on the link
  const weightLabel = (a: XY, b: XY, c: XY, m: number) => {
    const low = a.y > b.y ? a : b;
    const side = low.x < c.x ? 1 : -1;
    return (
      <Label x={c.x + side * 7} y={c.y + 6 + m * G * NPX} anchor={side > 0 ? "start" : "end"} color={C.ink3} size={11} mono>
        {`${m} kg`}
      </Label>
    );
  };
  const over = { shoulder: Math.abs(tau.tau1) > LIMIT.shoulder, elbow: Math.abs(tau.tau2) > LIMIT.elbow };

  const bar = (i: 0 | 1, name: "shoulder" | "elbow", value: number) => {
    const lim = LIMIT[name];
    const full = lim * 1.6; // bar scale: the limit sits at 62.5% of the height
    const k = (BAR_BOT - BAR_TOP) / full;
    const hgt = Math.min(Math.abs(value), full) * k;
    const yl = BAR_BOT - lim * k;
    const bad = over[name];
    const x = BAR_X[i];
    return (
      <g key={name}>
        <rect x={x - BAR_W / 2} y={BAR_TOP} width={BAR_W} height={BAR_BOT - BAR_TOP} rx={4} fill={C.surface2} stroke={C.line} />
        <rect x={x - BAR_W / 2} y={BAR_BOT - lim * k} width={BAR_W} height={lim * k} rx={4} fill={mix(C.good, 0.08)} />
        <rect x={x - BAR_W / 2 + 4} y={rnd(BAR_BOT - hgt)} width={BAR_W - 8} height={rnd(hgt)} rx={3} fill={bad ? C.b : C.signal} />
        <line x1={x - BAR_W / 2 - 6} x2={x + BAR_W / 2 + 6} y1={rnd(yl)} y2={rnd(yl)} stroke={C.ink} strokeWidth={2} />
        <Label x={x} y={rnd(yl) - 6} color={C.ink2} size={11} mono>
          {`limit ${lim}`}
        </Label>
        <Label x={x} y={BAR_BOT + 18} color={C.ink} weight={600} size={12}>
          {name}
        </Label>
        <Label x={x} y={BAR_TOP - 8} color={bad ? C.b : C.signal} weight={700} size={12} mono>
          {Math.abs(value).toFixed(1)}
        </Label>
      </g>
    );
  };

  return (
    <VizFrame
      title="How hard each motor works to hold still"
      hint="Drag the hand · change the load"
      readouts={
        <>
          <Readout label="shoulder" value={`${Math.abs(tau.tau1).toFixed(1)} N·m`} color={over.shoulder ? C.b : C.signal} big />
          <Readout label="elbow" value={`${Math.abs(tau.tau2).toFixed(1)} N·m`} color={over.elbow ? C.b : C.signal} big />
          {(over.shoulder || over.elbow) && <Readout label="✗" value={over.shoulder ? "shoulder can't hold it" : "elbow can't hold it"} color={C.bad} />}
        </>
      }
      controls={
        <Slider
          label="Load in the gripper"
          value={payload}
          min={0}
          max={4}
          step={0.1}
          onChange={setPayload}
          format={(v) => `${v.toFixed(1)} kg`}
        />
      }
      caption="Links 0.5 m (4 kg) and 0.4 m (2.5 kg), in a vertical plane. Bars show torque in N·m; the line across each bar is that motor's limit."
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-link arm holding a load, with bars for each joint's torque">
        <HatchDefs id={ids.hatch} />
        {/* floor */}
        <rect x={10} y={Y(FLOOR)} width={370} height={10} fill={`url(#${ids.hatch})`} />
        <line x1={10} x2={380} y1={Y(FLOOR)} y2={Y(FLOOR)} stroke={C.ink2} strokeWidth={1.5} />
        <Pedestal x={SX} y={SY + 10} floorY={Y(FLOOR)} hatchId={ids.hatch} />
        {/* horizontal reference through the shoulder */}
        <line x1={20} x2={372} y1={SY} y2={SY} stroke={C.line} strokeDasharray="4 5" />

        {/* lever arm of the load about the shoulder */}
        <line x1={s.x} x2={rnd(h.x)} y1={Y(FLOOR) - 18} y2={Y(FLOOR) - 18} stroke={C.ink3} strokeWidth={1.4} />
        <line x1={s.x} x2={s.x} y1={Y(FLOOR) - 24} y2={Y(FLOOR) - 12} stroke={C.ink3} strokeWidth={1.4} />
        <line x1={rnd(h.x)} x2={rnd(h.x)} y1={Y(FLOOR) - 24} y2={Y(FLOOR) - 12} stroke={C.ink3} strokeWidth={1.4} />
        <line x1={rnd(h.x)} x2={rnd(h.x)} y1={rnd(h.y + box + 8)} y2={Y(FLOOR) - 18} stroke={C.ink3} strokeDasharray="2 4" />
        {Math.abs(arm.hand.x) > 0.12 && (
          <Label x={(s.x + h.x) / 2} y={Y(FLOOR) - 25} color={C.ink2} size={11} mono>
            {`${Math.abs(arm.hand.x).toFixed(2)} m`}
          </Label>
        )}

        <ArmChain pts={[s, e, h]} />
        {/* weights at the link centres */}
        <Weight x={c1.x} y={c1.y + 6} len={M1 * G * NPX} />
        <Weight x={c2.x} y={c2.y + 6} len={M2 * G * NPX} />
        {weightLabel(s, e, c1, M1)}
        {weightLabel(e, h, c2, M2)}

        {/* the payload hangs from the hand */}
        {payload > 0.04 && (
          <g>
            <line x1={rnd(h.x)} x2={rnd(h.x)} y1={rnd(h.y + 6)} y2={rnd(h.y + 10)} stroke={C.ink} strokeWidth={2} />
            <rect x={rnd(h.x - box / 2)} y={rnd(h.y + 10)} width={rnd(box)} height={rnd(box)} rx={2} fill={C.surface3} stroke={C.ink} strokeWidth={2} />
            <Label x={rnd(h.x + box / 2 + 6)} y={rnd(h.y + 10 + box / 2 + 4)} anchor="start" color={C.ink} weight={600} size={12} mono>
              {`${payload.toFixed(1)} kg`}
            </Label>
          </g>
        )}

        {/* drag handle on the hand */}
        <g {...drag.handlers}>
          <circle cx={rnd(h.x)} cy={rnd(h.y)} r={22} fill="transparent" />
          <circle cx={rnd(h.x)} cy={rnd(h.y)} r={drag.dragging ? 9 : 7.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </g>

        {/* torque bars */}
        <line x1={392} x2={392} y1={30} y2={H - 20} stroke={C.line} />
        <Label x={459} y={24} color={C.ink3} size={11}>
          torque (N·m)
        </Label>
        {bar(0, "shoulder", tau.tau1)}
        {bar(1, "elbow", tau.tau2)}
      </svg>
    </VizFrame>
  );
}
