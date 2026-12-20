"use client";

import { useRef, useState } from "react";
import {
  Axes,
  Label,
  Readout,
  Slider,
  VizFrame,
  clamp,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useSvgDrag,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * A cart on a spring. Its state is two numbers, position and velocity, so the whole state is
 * one dot on a plane. Drag the cart, let go, and watch the dot trace the cart's history.
 */

const W = 560;
const TRACK = { y: 56, x0: 40, x1: 520 };
const PX = scaleLinear([-1, 1], [TRACK.x0 + 20, TRACK.x1 - 20]);
const PH = { t: 104, b: 380 };
const H = PH.b + 40;
const SX = scaleLinear([-1, 1], [150, 430]);
const SV = scaleLinear([-2.6, 2.6], [PH.b, PH.t]);
const K = 6; // spring stiffness per kg
const DT = 1 / 240;

export function PhasePortrait() {
  const [damping, setDamping] = useState(0.6);
  const [state, setState] = useState({ x: 0.75, v: 0 });
  const [trail, setTrail] = useState<{ x: number; v: number }[]>([]);
  const [held, setHeld] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const acc = useRef(0);

  const drag = useSvgDrag(
    svg,
    (p) => {
      setHeld(true);
      setTrail([]);
      setState({ x: clamp(PX.invert(p.x), -1, 1), v: 0 });
    },
    () => setHeld(false),
  );

  useAnimationFrame((dt) => {
    if (held) return;
    acc.current += dt;
    let { x, v } = state;
    let steps = 0;
    while (acc.current >= DT && steps < 40) {
      const a = -K * x - damping * v;
      v += a * DT;
      x += v * DT;
      acc.current -= DT;
      steps++;
    }
    if (Math.abs(x) < 0.002 && Math.abs(v) < 0.01) return;
    setState({ x, v });
    setTrail((tr) => (tr.length > 900 ? [...tr.slice(-900), { x, v }] : [...tr, { x, v }]));
  }, inView && !held);

  const cartX = PX(state.x);
  const coils = Array.from({ length: 13 }, (_, i) => {
    const xx = TRACK.x0 + ((cartX - 26 - TRACK.x0) * i) / 12;
    return `${i ? "L" : "M"}${xx.toFixed(1)} ${TRACK.y + (i % 2 ? -9 : 9) * (i > 0 && i < 12 ? 1 : 0)}`;
  }).join(" ");

  return (
    <VizFrame
      title="A whole state is one dot"
      hint="Drag the cart and let go"
      readouts={
        <>
          <Readout label="position" value={`${state.x >= 0 ? " " : ""}${state.x.toFixed(2)} m`} color={C.ink} />
          <Readout label="velocity" value={`${state.v >= 0 ? " " : ""}${state.v.toFixed(2)} m/s`} color={C.gradInk} />
        </>
      }
      controls={
        <Slider label="Friction (damping)" value={damping} min={0} max={3} step={0.1} onChange={setDamping} format={(v) => v.toFixed(1)} />
      }
      caption="The spring pulls the cart to the middle. Each moment, the pair (position, velocity) is one point on the plane below; over time the points draw a spiral."
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A cart on a spring and its state plotted as position against velocity">
          {/* the cart and spring */}
          <line x1={TRACK.x0} x2={TRACK.x1} y1={TRACK.y + 24} y2={TRACK.y + 24} stroke={C.lineStrong} />
          <rect x={TRACK.x0 - 10} y={TRACK.y - 26} width={10} height={50} fill={C.surface3} stroke={C.ink2} />
          <path d={coils} fill="none" stroke={C.ink3} strokeWidth={1.6} />
          <line x1={PX(0)} x2={PX(0)} y1={TRACK.y - 30} y2={TRACK.y + 28} stroke={C.a} strokeDasharray="3 4" />
          <g {...drag.handlers}>
            <rect x={cartX - 26} y={TRACK.y - 18} width={52} height={36} rx={8} fill={C.surface} stroke={C.ink} strokeWidth={2.2} />
            <circle cx={cartX - 13} cy={TRACK.y + 20} r={4} fill={C.ink} />
            <circle cx={cartX + 13} cy={TRACK.y + 20} r={4} fill={C.ink} />
          </g>
          {Math.abs(state.v) > 0.05 && (
            <line
              x1={cartX}
              y1={TRACK.y}
              x2={cartX + clamp(state.v * 26, -70, 70)}
              y2={TRACK.y}
              stroke={C.grad}
              strokeWidth={3}
              strokeLinecap="round"
            />
          )}

          {/* state space */}
          <Axes x={SX} y={SV} xTicks={[-1, -0.5, 0, 0.5, 1]} yTicks={[-2, -1, 0, 1, 2]} xLabel="Position (m)" yLabel="Velocity (m/s)" />
          <path
            d={trail.map((p, i) => `${i ? "L" : "M"}${SX(p.x).toFixed(1)} ${SV(clamp(p.v, -2.6, 2.6)).toFixed(1)}`).join(" ")}
            fill="none"
            stroke={C.signal}
            strokeWidth={1.8}
            opacity={0.8}
          />
          <line x1={SX(state.x)} x2={SX(state.x)} y1={SV(0)} y2={SV(clamp(state.v, -2.6, 2.6))} stroke={C.ink3} strokeDasharray="2 3" />
          <circle cx={SX(state.x)} cy={SV(clamp(state.v, -2.6, 2.6))} r={7} fill={C.signal} stroke={C.surface} strokeWidth={2} />
          <Label x={SX(1) + 6} y={PH.t + 12} anchor="end" color={C.ink3} size={11}>
            state space
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}
