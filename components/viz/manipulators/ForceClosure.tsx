"use client";

import { useRef, useState } from "react";
import { Arrow, Label, Readout, Slider, VizFrame, useSvgDrag } from "@/components/viz/kit";
import { C, withAlpha } from "@/lib/palette";
import { closestOnSegment, rnd, type XY } from "./arm";

/**
 * Two fingers squeeze an object along the line between them. Drag each contact around the edge.
 * The grasp is force closure when that line sits inside both friction cones: then squeezing
 * harder lets it resist any push. Outside a cone, the squeeze itself pushes the object out.
 */

const W = 560;
const H = 300;
const POLY: XY[] = [
  { x: 196, y: 238 },
  { x: 372, y: 238 },
  { x: 404, y: 150 },
  { x: 338, y: 62 },
  { x: 236, y: 74 },
  { x: 168, y: 150 },
];
const CENTRE = {
  x: POLY.reduce((s, p) => s + p.x, 0) / POLY.length,
  y: POLY.reduce((s, p) => s + p.y, 0) / POLY.length,
};

type Contact = { edge: number; t: number };

function locate(c: Contact) {
  const a = POLY[c.edge];
  const b = POLY[(c.edge + 1) % POLY.length];
  const p = { x: a.x + (b.x - a.x) * c.t, y: a.y + (b.y - a.y) * c.t };
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const len = Math.hypot(ex, ey);
  let n = { x: -ey / len, y: ex / len };
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (n.x * (CENTRE.x - mid.x) + n.y * (CENTRE.y - mid.y) < 0) n = { x: -n.x, y: -n.y };
  return { p, n }; // n points into the object
}

function nearestContact(q: XY): Contact {
  let best = { edge: 0, t: 0.5, d: Infinity };
  POLY.forEach((a, i) => {
    const b = POLY[(i + 1) % POLY.length];
    const r = closestOnSegment(q, a, b);
    if (r.d < best.d) best = { edge: i, t: Math.max(0.06, Math.min(0.94, r.t)), d: r.d };
  });
  return { edge: best.edge, t: best.t };
}

const angleBetween = (u: XY, v: XY) => {
  const c = (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y));
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
};

export function ForceClosure() {
  const [mu, setMu] = useState(0.4);
  const [ca, setCa] = useState<Contact>({ edge: 5, t: 0.5 });
  const [cb, setCb] = useState<Contact>({ edge: 1, t: 0.5 });
  const svg = useRef<SVGSVGElement>(null);
  const dragA = useSvgDrag(svg, (p) => setCa(nearestContact(p)));
  const dragB = useSvgDrag(svg, (p) => setCb(nearestContact(p)));

  const A = locate(ca);
  const B = locate(cb);
  const ab = { x: B.p.x - A.p.x, y: B.p.y - A.p.y };
  const ba = { x: -ab.x, y: -ab.y };
  const half = (Math.atan(mu) * 180) / Math.PI;
  const angA = angleBetween(ab, A.n);
  const angB = angleBetween(ba, B.n);
  const okA = angA <= half;
  const okB = angB <= half;
  const closure = okA && okB;
  const len = Math.hypot(ab.x, ab.y) || 1;
  const u = { x: ab.x / len, y: ab.y / len };

  const cone = (c: { p: XY; n: XY }, ok: boolean, key: string) => {
    const L = 78;
    const h = Math.atan(mu);
    const out = { x: -c.n.x, y: -c.n.y };
    const rot = (v: XY, a: number) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
    const e1 = rot(out, h);
    const e2 = rot(out, -h);
    return (
      <g key={key}>
        <path
          d={`M${rnd(c.p.x)} ${rnd(c.p.y)} L${rnd(c.p.x + e1.x * L)} ${rnd(c.p.y + e1.y * L)} L${rnd(c.p.x + e2.x * L)} ${rnd(c.p.y + e2.y * L)} Z`}
          fill={withAlpha(ok ? C.a : C.b, 0.12)}
        />
        <line x1={rnd(c.p.x)} y1={rnd(c.p.y)} x2={rnd(c.p.x + e1.x * L)} y2={rnd(c.p.y + e1.y * L)} stroke={ok ? C.a : C.b} strokeWidth={1.8} />
        <line x1={rnd(c.p.x)} y1={rnd(c.p.y)} x2={rnd(c.p.x + e2.x * L)} y2={rnd(c.p.y + e2.y * L)} stroke={ok ? C.a : C.b} strokeWidth={1.8} />
      </g>
    );
  };

  // fingers sit outside the object, on the squeeze line
  const fingerA = { x: A.p.x - u.x * 40, y: A.p.y - u.y * 40 };
  const fingerB = { x: B.p.x + u.x * 40, y: B.p.y + u.y * 40 };
  // the bad contact slides along its edge: show which way
  const slide = (c: { p: XY; n: XY }, push: XY) => {
    const tn = { x: -c.n.y, y: c.n.x };
    const s = push.x * tn.x + push.y * tn.y >= 0 ? 1 : -1;
    return { from: { x: c.p.x + tn.x * s * 10, y: c.p.y + tn.y * s * 10 }, to: { x: c.p.x + tn.x * s * 50, y: c.p.y + tn.y * s * 50 } };
  };

  return (
    <VizFrame
      title="Squeeze along a line"
      hint="Drag the two orange contacts around the edge"
      readouts={
        <>
          <Readout label="cone half-angle" value={`${half.toFixed(0)}°`} color={C.a} />
          <Readout label="finger 1, off its normal" value={`${angA.toFixed(0)}°`} color={okA ? C.ink : C.b} />
          <Readout label="finger 2, off its normal" value={`${angB.toFixed(0)}°`} color={okB ? C.ink : C.b} />
          <Readout label={closure ? "✓" : "✗"} value={closure ? "force closure" : "squeezes it out"} color={closure ? C.good : C.bad} big />
        </>
      }
      controls={
        <Slider label="Friction coefficient μ" value={mu} min={0.05} max={1} step={0.05} onChange={setMu} format={(v) => v.toFixed(2)} color={C.a} />
      }
      caption="The fingers push towards each other along the dashed line. Each cone shows the directions that contact can push in without slipping."
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Two finger contacts on an object, with friction cones and the line between them">
        <path d={`M${POLY.map((p) => `${p.x} ${p.y}`).join(" L")} Z`} fill={C.surface3} stroke={C.ink} strokeWidth={2.2} strokeLinejoin="round" />
        {cone(A, okA, "a")}
        {cone(B, okB, "b")}
        <line
          x1={rnd(fingerA.x)}
          y1={rnd(fingerA.y)}
          x2={rnd(fingerB.x)}
          y2={rnd(fingerB.y)}
          stroke={C.ink2}
          strokeWidth={1.5}
          strokeDasharray="5 5"
        />
        {/* fingers */}
        {[fingerA, fingerB].map((f, i) => (
          <g key={i}>
            <circle cx={rnd(f.x)} cy={rnd(f.y)} r={11} fill={C.surface} stroke={C.ink} strokeWidth={2.2} />
            <text x={rnd(f.x)} y={rnd(f.y) + 4.5} textAnchor="middle" fontSize={12} fontWeight={700} fill={C.ink}>
              {i + 1}
            </text>
          </g>
        ))}
        <Arrow from={{ x: fingerA.x + u.x * 12, y: fingerA.y + u.y * 12 }} to={{ x: A.p.x - u.x * 3, y: A.p.y - u.y * 3 }} color={C.signal} width={2.6} head={9} />
        <Arrow from={{ x: fingerB.x - u.x * 12, y: fingerB.y - u.y * 12 }} to={{ x: B.p.x + u.x * 3, y: B.p.y + u.y * 3 }} color={C.signal} width={2.6} head={9} />
        {!okA && (() => {
          const s = slide(A, u);
          return <Arrow from={s.from} to={s.to} color={C.grad} width={3} head={9} />;
        })()}
        {!okB && (() => {
          const s = slide(B, { x: -u.x, y: -u.y });
          return <Arrow from={s.from} to={s.to} color={C.grad} width={3} head={9} />;
        })()}

        {/* handles */}
        <g {...dragA.handlers}>
          <circle cx={rnd(A.p.x)} cy={rnd(A.p.y)} r={20} fill="transparent" />
          <circle cx={rnd(A.p.x)} cy={rnd(A.p.y)} r={dragA.dragging ? 8.5 : 7} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </g>
        <g {...dragB.handlers}>
          <circle cx={rnd(B.p.x)} cy={rnd(B.p.y)} r={20} fill="transparent" />
          <circle cx={rnd(B.p.x)} cy={rnd(B.p.y)} r={dragB.dragging ? 8.5 : 7} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        </g>
        {!closure && (
          <Label x={W / 2} y={H - 14} color={C.b} weight={600} size={13}>
            the squeeze line leaves a cone: that finger slides
          </Label>
        )}
      </svg>
    </VizFrame>
  );
}
