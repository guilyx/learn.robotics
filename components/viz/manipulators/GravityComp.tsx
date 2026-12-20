"use client";

import { useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Readout,
  Segmented,
  Slider,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { DEG, G, rnd } from "./arm";
import { Pedestal } from "./parts";

/**
 * One joint holding a link (0.5 m, 3 kg) plus a load at its tip, in a vertical plane.
 * A PD controller pulls the link towards the target angle. Without help, gravity drags it
 * below the target until the spring-like P term pushes back hard enough. Add gravity
 * compensation (feedforward) and the controller holds the target exactly.
 */

const W = 560;
const H = 300;
const PX = 300;
const JX = 170;
const JY = 150;
const L = 0.5;
const M = 3;
const KP = 60; // N·m per rad
const KD = 8; // N·m per rad/s
const FRICTION = 0.4;
const DT = 0.002;
const TAU_MAX = 45; // the motor saturates here

const gravity = (theta: number, payload: number) => G * Math.cos(theta) * (M * L * 0.5 + payload * L);

export function GravityComp() {
  const [target, setTarget] = useState(20 * DEG);
  const [payload, setPayload] = useState(1);
  const [comp, setComp] = useState<"off" | "on">("off");
  const [state, setState] = useState({ theta: 20 * DEG - gravity(20 * DEG, 1) / KP, omega: 0 });
  const [tau, setTau] = useState({ fb: gravity(20 * DEG, 1), ff: 0 });
  const acc = useRef(0);
  const svg = useRef<SVGSVGElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();

  const drag = useSvgDrag(svg, (p) => {
    const a = Math.atan2(-(p.y - JY), p.x - JX);
    setTarget(Math.max(-80 * DEG, Math.min(80 * DEG, a)));
  });

  useAnimationFrame((dt) => {
    acc.current += dt;
    let { theta, omega } = state;
    const inertia = (M * L * L) / 3 + payload * L * L;
    let fb = 0;
    let ff = 0;
    while (acc.current >= DT) {
      acc.current -= DT;
      ff = comp === "on" ? gravity(theta, payload) : 0;
      fb = Math.max(-TAU_MAX - ff, Math.min(TAU_MAX - ff, KP * (target - theta) - KD * omega));
      const alpha = (fb + ff - gravity(theta, payload) - FRICTION * omega) / inertia;
      omega += alpha * DT;
      theta += omega * DT;
    }
    setState({ theta, omega });
    setTau({ fb, ff });
  }, inView);

  const err = (target - state.theta) / DEG;
  const tip = { x: JX + L * PX * Math.cos(state.theta), y: JY - L * PX * Math.sin(state.theta) };
  const tgt = { x: JX + (L * PX + 26) * Math.cos(target), y: JY - (L * PX + 26) * Math.sin(target) };
  const box = 14 + payload * 6;

  const BX = 476;
  const BY0 = 170;
  const k = 3.4; // px per N·m
  const yc = (v: number) => Math.max(34, Math.min(H - 8, v)); // keep bars inside the picture
  const total = tau.fb + tau.ff;

  return (
    <VizFrame
      title="Holding an angle against gravity"
      hint="Drag the blue target · turn compensation on"
      readouts={
        <>
          <Readout label="target" value={`${(target / DEG).toFixed(0)}°`} color={C.a} />
          <Readout
            label="sags by"
            value={`${Math.abs(err).toFixed(1)}°`}
            color={Math.abs(err) < 0.5 ? C.good : C.b}
            big
          />
          <Readout label="feedforward" value={`${tau.ff.toFixed(1)} N·m`} color={C.signal} />
          <Readout label="feedback" value={`${tau.fb.toFixed(1)} N·m`} color={C.signal} />
        </>
      }
      controls={
        <>
          <Segmented
            label="Gravity compensation"
            options={[
              { value: "off", label: "Off (PD only)" },
              { value: "on", label: "On (PD + feedforward)" },
            ]}
            value={comp}
            onChange={setComp}
          />
          <Slider label="Load at the tip" value={payload} min={0} max={3} step={0.1} onChange={setPayload} format={(v) => `${v.toFixed(1)} kg`} />
        </>
      }
      caption="Link 0.5 m, 3 kg. Feedback (dashed bar) is a PD controller: 60 N·m per radian of error, minus 8 × the speed. Feedforward (solid bar) is the gravity torque for the current angle, worked out from the masses."
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A single arm link held at an angle by a controller, with and without gravity compensation">
          <HatchDefs id={ids.hatch} />
          <line x1={20} x2={380} y1={H - 22} y2={H - 22} stroke={C.ink2} strokeWidth={1.5} />
          <rect x={20} y={H - 22} width={360} height={10} fill={`url(#${ids.hatch})`} />
          <Pedestal x={JX} y={JY + 10} floorY={H - 22} hatchId={ids.hatch} />
          <line x1={JX} x2={JX + L * PX + 40} y1={JY} y2={JY} stroke={C.line} strokeDasharray="4 5" />

          {/* target */}
          <line x1={JX} y1={JY} x2={rnd(tgt.x)} y2={rnd(tgt.y)} stroke={C.a} strokeWidth={2} strokeDasharray="6 5" />
          <g {...drag.handlers}>
            <circle cx={rnd(tgt.x)} cy={rnd(tgt.y)} r={20} fill="transparent" />
            <circle cx={rnd(tgt.x)} cy={rnd(tgt.y)} r={drag.dragging ? 9 : 7.5} fill={C.a} stroke={C.surface} strokeWidth={2} />
          </g>

          {/* the link */}
          <line x1={JX} y1={JY} x2={rnd(tip.x)} y2={rnd(tip.y)} stroke={C.ink} strokeWidth={11} strokeLinecap="round" />
          <line x1={JX} y1={JY} x2={rnd(tip.x)} y2={rnd(tip.y)} stroke={C.surface2} strokeWidth={6.6} strokeLinecap="round" />
          <circle cx={JX} cy={JY} r={9} fill={C.surface} stroke={C.ink} strokeWidth={2.2} />
          <circle cx={JX} cy={JY} r={2.6} fill={C.ink} />
          {payload > 0.04 && (
            <g>
              <line x1={rnd(tip.x)} x2={rnd(tip.x)} y1={rnd(tip.y)} y2={rnd(tip.y + 8)} stroke={C.ink} strokeWidth={2} />
              <rect x={rnd(tip.x - box / 2)} y={rnd(tip.y + 8)} width={rnd(box)} height={rnd(box)} rx={2} fill={C.surface3} stroke={C.ink} strokeWidth={2} />
            </g>
          )}
          <circle cx={rnd(tip.x)} cy={rnd(tip.y)} r={6} fill={C.signal} stroke={C.surface} strokeWidth={2} />
          {Math.abs(err) >= 0.5 && (
            <Label x={rnd(tip.x + box / 2 + 10)} y={rnd(tip.y) + (err > 0 ? 22 : -10)} anchor="start" color={C.b} weight={600} size={12}>
              {`${Math.abs(err).toFixed(1)}° ${err > 0 ? "low" : "high"}`}
            </Label>
          )}

          {/* torque split: feedforward (solid) plus feedback (dashed), stacked */}
          <line x1={392} x2={392} y1={24} y2={H - 20} stroke={C.line} />
          <Label x={BX} y={24} color={C.ink3} size={11}>
            motor torque (N·m)
          </Label>
          <line x1={BX - 44} x2={BX + 44} y1={BY0} y2={BY0} stroke={C.lineStrong} />
          <Label x={BX - 48} y={BY0 + 4} anchor="end" color={C.ink3} size={11} mono>
            0
          </Label>
          {tau.ff > 0.05 && <rect x={BX - 20} y={rnd(yc(BY0 - tau.ff * k))} width={40} height={rnd(BY0 - yc(BY0 - tau.ff * k))} fill={C.signal} rx={2} />}
          {Math.abs(tau.fb) > 0.05 && (
            <rect
              x={BX - 20}
              y={rnd(yc(Math.min(BY0 - tau.ff * k, BY0 - tau.ff * k - tau.fb * k)))}
              width={40}
              height={rnd(Math.abs(yc(BY0 - tau.ff * k - tau.fb * k) - yc(BY0 - tau.ff * k)))}
              fill={C.surface}
              stroke={C.signal}
              strokeWidth={2}
              strokeDasharray="4 3"
              rx={2}
            />
          )}
          <Label x={BX} y={rnd(Math.max(46, yc(Math.min(BY0, BY0 - Math.max(total, tau.ff) * k)) - 8))} color={C.signal} weight={700} size={12} mono>
            {total.toFixed(1)}
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}
