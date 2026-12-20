"use client";

import { useState, type ReactNode } from "react";
import { Arrow, Label, Legend, Readout, Segmented, Slider, VizFrame } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { Aerofoil } from "./parts";
import { PLANE_WEIGHT, TRANS, lift } from "./flight";

/**
 * Three ways to build an aircraft that hovers and cruises. Slide the airspeed from hover to cruise
 * and watch each one hand its weight from rotors to wing.
 */

const W = 560;
const H = 290;
const CX = 270;
const CY = 172;
const WPX = 96; // arrow length for the full weight

type Kind = "quadplane" | "tiltrotor" | "tailsitter";

const ABOUT: Record<Kind, string> = {
  quadplane: "A plane with four extra lift rotors and a pusher propeller. Simple, but in cruise it carries the lift rotors as dead weight and drag.",
  tiltrotor: "The same rotors lift in hover and pull in cruise, by tilting from pointing up to pointing forward. Fewer motors, but a tilt mechanism to build and control.",
  tailsitter: "The whole aircraft stands on its tail to hover, then pitches over to fly on its wing. No extra mechanism, but in hover its wing catches every gust.",
};

const rad = (d: number) => (d * Math.PI) / 180;

export function VtolTypes({ initialKind = "quadplane" }: { initialKind?: Kind }) {
  const [kind, setKind] = useState<Kind>(initialKind);
  const [v, setV] = useState(0);
  const wingShare = Math.min(1, lift(v, TRANS.alpha) / PLANE_WEIGHT);
  const rotorShare = 1 - wingShare;
  const drag = 0.2 * Math.min(1, v / 10); // forward push needed, in weights (drawing only)
  // angle of the rotor thrust above the horizontal, for craft whose rotors tilt
  const thrustAngle = Math.atan2(rotorShare, Math.max(1e-6, drag));
  const thrust = Math.hypot(rotorShare, drag);

  const wingAt = kind === "tailsitter" ? { x: CX, y: CY } : { x: CX, y: CY - 20 };
  const wingLift = wingShare > 0.01 && (
    <Arrow from={wingAt} to={{ x: wingAt.x, y: wingAt.y - 8 - wingShare * WPX }} color={C.a} width={3.2} head={11} />
  );
  const weight = <Arrow from={{ x: CX, y: CY }} to={{ x: CX, y: CY + WPX }} color={C.ink} width={2.6} head={10} />;
  const motion = v > 0.2 && <Arrow from={{ x: W - 92, y: 40 }} to={{ x: W - 92 + 14 + (v / 16) * 60, y: 40 }} color={C.grad} width={3} head={10} />;

  let craft: ReactNode;
  if (kind === "quadplane") {
    craft = (
      <g>
        {/* fuselage, tail, boom */}
        <path d={`M${CX - 120} ${CY - 6} L${CX + 92} ${CY - 10} Q${CX + 124} ${CY - 2} ${CX + 92} ${CY + 8} L${CX - 120} ${CY + 4} Z`} fill={C.surface} stroke={C.ink} strokeWidth={2} />
        <path d={`M${CX - 112} ${CY - 6} L${CX - 128} ${CY - 40} L${CX - 112} ${CY - 40} L${CX - 92} ${CY - 7}`} fill={C.surface} stroke={C.ink} strokeWidth={2} />
        <line x1={CX - 84} x2={CX + 96} y1={CY - 22} y2={CY - 22} stroke={C.ink} strokeWidth={3} strokeLinecap="round" />
        {[-84, 96].map((dx) => (
          <g key={dx}>
            <line x1={CX + dx} x2={CX + dx} y1={CY - 22} y2={CY - 32} stroke={C.ink} strokeWidth={2.4} />
            <ellipse cx={CX + dx} cy={CY - 33} rx={30} ry={2.4} fill={C.surface} stroke={C.ink} strokeWidth={1.8} />
            {rotorShare > 0.01 && <Arrow from={{ x: CX + dx, y: CY - 36 }} to={{ x: CX + dx, y: CY - 36 - (rotorShare * WPX) / 2 }} color={C.signal} width={3} head={10} />}
          </g>
        ))}
        {/* pusher at the tail */}
        <ellipse cx={CX - 126} cy={CY - 1} rx={2.4} ry={22} fill={C.surface} stroke={C.ink} strokeWidth={1.8} />
        <Arrow from={{ x: CX - 126, y: CY + 34 }} to={{ x: CX - 126 + 30 + 40 * Math.max(0.3, drag / 0.2), y: CY + 34 }} color={C.signal} width={3} head={10} />
        <Aerofoil x={CX} y={CY - 20} len={74} angle={rad(TRANS.alpha)} facing="right" />
        <Label x={CX - 126} y={CY + 54} anchor="start" size={12} color={C.signal}>
          pusher
        </Label>
        <Label x={CX + 96} y={CY - 46 - (rotorShare * WPX) / 2} size={12} color={C.signal}>
          {rotorShare > 0.01 ? "lift rotor" : "lift rotors off"}
        </Label>
      </g>
    );
  } else if (kind === "tiltrotor") {
    const nx = Math.cos(thrustAngle);
    const ny = -Math.sin(thrustAngle);
    const pivot = { x: CX + 4, y: CY - 20 };
    const hub = { x: pivot.x + nx * 34, y: pivot.y + ny * 34 };
    craft = (
      <g>
        <path d={`M${CX - 120} ${CY - 6} L${CX + 92} ${CY - 10} Q${CX + 124} ${CY - 2} ${CX + 92} ${CY + 8} L${CX - 120} ${CY + 4} Z`} fill={C.surface} stroke={C.ink} strokeWidth={2} />
        <path d={`M${CX - 112} ${CY - 6} L${CX - 128} ${CY - 40} L${CX - 112} ${CY - 40} L${CX - 92} ${CY - 7}`} fill={C.surface} stroke={C.ink} strokeWidth={2} />
        <Aerofoil x={CX} y={CY - 20} len={74} angle={rad(TRANS.alpha)} facing="right" />
        {/* nacelle and rotor disc, perpendicular to it */}
        <line x1={pivot.x} y1={pivot.y} x2={hub.x} y2={hub.y} stroke={C.ink} strokeWidth={7} strokeLinecap="round" />
        <line x1={hub.x - ny * 46} y1={hub.y + nx * 46} x2={hub.x + ny * 46} y2={hub.y - nx * 46} stroke={C.ink} strokeWidth={2.4} strokeLinecap="round" />
        <Arrow from={hub} to={{ x: hub.x + nx * (12 + 0.8 * thrust * WPX), y: hub.y + ny * (12 + 0.8 * thrust * WPX) }} color={C.signal} width={3.2} head={11} />
        <Label x={hub.x + nx * (22 + 0.8 * thrust * WPX) + 8} y={hub.y + ny * (22 + 0.8 * thrust * WPX) + 4} anchor="start" size={12} color={C.signal}>
          tilting rotor
        </Label>
      </g>
    );
  } else {
    // the whole craft pitches: nose up (90°) in hover, down to the wing's angle in cruise
    const pitch = Math.max(rad(TRANS.alpha), thrustAngle);
    const ux = Math.cos(pitch);
    const uy = -Math.sin(pitch);
    const len = 120;
    const nose = { x: CX + ux * (len * 0.25 + 4), y: CY + uy * (len * 0.25 + 4) };
    const quarter = { x: nose.x - ux * (len * 0.25 + 4), y: nose.y - uy * (len * 0.25 + 4) };
    const tl = 12 + 0.8 * thrust * WPX;
    craft = (
      <g>
        <Aerofoil x={quarter.x} y={quarter.y} len={len} angle={pitch} facing="right" />
        <line x1={nose.x - uy * 40} y1={nose.y + ux * 40} x2={nose.x + uy * 40} y2={nose.y - ux * 40} stroke={C.ink} strokeWidth={2.4} strokeLinecap="round" />
        <Arrow from={nose} to={{ x: nose.x + ux * tl, y: nose.y + uy * tl }} color={C.signal} width={3.2} head={11} />
        <Label x={nose.x + ux * (tl + 10) + 8} y={nose.y + uy * (tl + 10) + 4} anchor="start" size={12} color={C.signal}>
          propellers
        </Label>
      </g>
    );
  }

  return (
    <VizFrame
      title="Hover, then cruise"
      hint="Slide from hover to cruise"
      readouts={
        <>
          <Readout label="airspeed" value={`${v.toFixed(1)} m/s`} color={C.gradInk} />
          <Readout label="wing carries" value={`${Math.round(wingShare * 100)}%`} color={C.a} />
          <Readout label="rotors carry" value={`${Math.round(rotorShare * 100)}%`} color={C.signal} />
        </>
      }
      controls={
        <>
          <Segmented
            label="Aircraft"
            options={[
              { value: "quadplane" as Kind, label: "Quadplane" },
              { value: "tiltrotor" as Kind, label: "Tilt-rotor" },
              { value: "tailsitter" as Kind, label: "Tail-sitter" },
            ]}
            value={kind}
            onChange={setKind}
          />
          <Slider label="Airspeed" value={v} min={0} max={16} step={0.5} onChange={setV} format={(x) => (x === 0 ? "hover" : `${x.toFixed(1)} m/s`)} />
        </>
      }
      caption={
        <div className="space-y-2">
          <p>{ABOUT[kind]}</p>
          <Legend
            items={[
              { color: C.signal, label: "rotor thrust", shape: "line" },
              { color: C.a, label: "wing lift", shape: "line" },
              { color: C.ink, label: "weight", shape: "line" },
              { color: C.grad, label: "flying forward", shape: "line" },
            ]}
          />
        </div>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label={`A ${kind} seen from the side, with its forces`}>
        <line x1={20} x2={W - 20} y1={H - 16} y2={H - 16} stroke={C.lineStrong} />
        {motion}
        {v > 0.2 && (
          <Label x={W - 92} y={60} anchor="start" size={12} color={C.gradInk}>
            flying this way
          </Label>
        )}
        {weight}
        {craft}
        {wingLift}
        <circle cx={CX} cy={CY} r={4} fill={C.ink} />
      </svg>
    </VizFrame>
  );
}
