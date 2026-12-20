"use client";

import { useMemo, useRef, useState } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Legend,
  Readout,
  Segmented,
  Slider,
  VizFrame,
  clamp,
  scaleLinear,
  useSvgDrag,
  useReadableFontSize,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { rng } from "@/lib/data";
import { DEG, fk2, reachAtBend } from "./kin";
import { ArmLink, Hand, RevoluteJoint } from "./parts";

/**
 * Paint the workspace by sampling. Each dot on the left is one random setting of the two
 * joints (inside their limits); the matching dot on the right is where that puts the hand.
 * Tighten the joint limits and watch the ring lose pieces.
 */

const W = 560;
const H = 330;
const L1 = 1.0;
const L2 = 0.6;
// joint space panel (θ1 is centred on straight up, 90°)
const QX = scaleLinear([-90, 270], [64, 246]);
const QY = scaleLinear([-180, 180], [262, 74]);
// workspace panel, same scale on x and y
const PX = 82;
const CX = 408;
const CY = 178;
const X = scaleLinear([0, 1], [CX, CX + PX]);
const Y = scaleLinear([0, 1], [CY, CY - PX]);

const N = 2000;
const U = (() => {
  const r = rng(11);
  return Array.from({ length: N }, () => [r(), r()] as const);
})();

/** Many small circles as one path, so thousands of dots stay cheap to draw. */
function dots(pts: { x: number; y: number }[], r: number) {
  return pts.map((p) => `M${(p.x - r).toFixed(1)} ${p.y.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join("");
}

export function WorkspacePainter({ shoulder = 180, elbow = 180 }: { shoulder?: number; elbow?: number }) {
  const [a, setA] = useState(Number(shoulder)); // shoulder can turn 90° ± a
  const [b, setB] = useState(Number(elbow)); // elbow can bend ± b
  const [n, setN] = useState(500);
  const [q, setQ] = useState({ t1: 60, t2: 70 });
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();
  const [tref, fs] = useReadableFontSize<SVGGElement>(12, 17);

  const lo1 = 90 - a;
  const hi1 = 90 + a;
  const q1 = clamp(q.t1, lo1, hi1);
  const q2 = clamp(q.t2, -b, b);

  const { qd, wd } = useMemo(() => {
    const qs: { x: number; y: number }[] = [];
    const ws: { x: number; y: number }[] = [];
    for (let i = 0; i < n; i++) {
      const t1 = lo1 + U[i][0] * (hi1 - lo1);
      const t2 = -b + U[i][1] * 2 * b;
      qs.push({ x: QX(t1), y: QY(t2) });
      const { hand } = fk2(t1 * DEG, t2 * DEG, L1, L2);
      ws.push({ x: X(hand.x), y: Y(hand.y) });
    }
    return { qd: dots(qs, 1.5), wd: dots(ws, 1.5) };
  }, [n, lo1, hi1, b]);

  const drag = useSvgDrag(svg, (p) => {
    setQ({ t1: clamp(QX.invert(p.x), lo1, hi1), t2: clamp(QY.invert(p.y), -b, b) });
  });

  const { elbow: e, hand: h } = fk2(q1 * DEG, q2 * DEG, L1, L2);
  const rMin = reachAtBend(b * DEG, L1, L2);
  const rMax = L1 + L2;
  const outer = rMax * PX;
  const inner = Math.abs(L1 - L2) * PX;

  return (
    <VizFrame
      title="Paint the workspace"
      hint="Change the joint limits · drag the orange dot on the left"
      readouts={
        <>
          <Readout label="closest reach" value={`${rMin.toFixed(2)} m`} color={C.ink} />
          <Readout label="furthest reach" value={`${rMax.toFixed(2)} m`} color={C.ink} />
          <Readout label="samples" value={n} color={C.ink2} />
        </>
      }
      controls={
        <>
          <Slider
            label="Shoulder can turn (from straight up)"
            value={a}
            min={10}
            max={180}
            step={5}
            onChange={setA}
            format={(v) => `±${v.toFixed(0)}°`}
          />
          <Slider label="Elbow can bend" value={b} min={10} max={180} step={5} onChange={setB} format={(v) => `±${v.toFixed(0)}°`} />
          <Segmented
            label="Random samples"
            options={[50, 500, 2000].map((k) => ({ value: k, label: String(k) }))}
            value={n}
            onChange={setN}
          />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "one random joint setting (left) and where it puts the hand (right)" },
            { color: C.ink3, label: "the full ring, with no limits", shape: "line" },
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Random joint angles on the left and the hand positions they give on the right">
        <HatchDefs id={ids.hatch} />
        <g ref={tref}>
          <Label x={(QX(-90) + QX(270)) / 2} y={22} color={C.ink} weight={600} size={fs * 1.05}>
            Joint angles
          </Label>
          <Label x={CX} y={22} color={C.ink} weight={600} size={fs * 1.05}>
            Where the hand goes
          </Label>
          <Label x={QX(-90) - 6} y={QY(180) - 10} anchor="start" color={C.ink2} size={fs * 0.92}>
            elbow θ₂ (°)
          </Label>
        </g>
        {/* joint space: limits are walls */}
        <rect x={QX(-90)} y={QY(180)} width={QX(270) - QX(-90)} height={QY(-180) - QY(180)} fill={C.surface2} />
        <rect x={QX(-90)} y={QY(180)} width={QX(270) - QX(-90)} height={QY(-180) - QY(180)} fill={`url(#${ids.hatch})`} />
        <rect x={QX(lo1)} y={QY(b)} width={QX(hi1) - QX(lo1)} height={QY(-b) - QY(b)} fill={C.surface} stroke={C.ink2} strokeWidth={1.2} />
        <Axes
          x={QX}
          y={QY}
          xTicks={[-90, 0, 90, 180, 270]}
          yTicks={[-180, -90, 0, 90, 180]}
          xLabel="shoulder θ₁ (°)"
          grid={false}
        />
        <path d={qd} fill={C.signal} opacity={0.75} />
        <g {...drag.handlers}>
          <circle cx={QX(q1)} cy={QY(q2)} r={16} fill="transparent" />
          <circle cx={QX(q1)} cy={QY(q2)} r={drag.dragging ? 8 : 6.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </g>

        {/* workspace */}
        <circle cx={CX} cy={CY} r={outer} fill="none" stroke={C.ink3} strokeWidth={1.4} strokeDasharray="5 5" />
        <circle cx={CX} cy={CY} r={inner} fill="none" stroke={C.ink3} strokeWidth={1.4} strokeDasharray="5 5" />
        <line x1={CX - outer - 8} x2={CX + outer + 8} y1={CY} y2={CY} stroke={C.line} />
        <line x1={CX} x2={CX} y1={CY - outer - 8} y2={CY + outer + 8} stroke={C.line} />
        <path d={wd} fill={C.signal} opacity={0.75} />
        <circle cx={CX} cy={CY} r={rMin * PX} fill="none" stroke={mix(C.signal, 0.7)} strokeWidth={1.2} opacity={b < 179 ? 1 : 0} />
        <ArmLink a={{ x: CX, y: CY }} b={{ x: X(e.x), y: Y(e.y) }} width={9} />
        <ArmLink a={{ x: X(e.x), y: Y(e.y) }} b={{ x: X(h.x), y: Y(h.y) }} width={9} />
        <RevoluteJoint x={CX} y={CY} r={6} />
        <RevoluteJoint x={X(e.x)} y={Y(e.y)} r={5.5} />
        <Hand x={X(h.x)} y={Y(h.y)} r={6} />
        <Label x={CX + outer * Math.cos(-0.78) + 4} y={CY - outer * Math.sin(-0.78) + fs} anchor="start" color={C.ink3} size={fs * 0.92} mono>
          {`${rMax.toFixed(1)} m`}
        </Label>
        <Label x={CX + 4} y={CY + inner + fs + 2} anchor="start" color={C.ink3} size={fs * 0.92} mono>
          {`${Math.abs(L1 - L2).toFixed(1)} m`}
        </Label>
      </svg>
    </VizFrame>
  );
}
