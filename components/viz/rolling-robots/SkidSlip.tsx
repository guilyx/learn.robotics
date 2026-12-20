"use client";

import { useState } from "react";
import { Arrow, Label, Legend, Readout, Segmented, Slider, VizFrame } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { contactVelocity, G } from "./rolling";
import { Wheel } from "./parts";

/**
 * A skid-steer robot turning. Each contact patch has to move along the wheel (it rolls, yellow)
 * and sideways (it scrapes, crimson). The scraping is friction doing work: energy lost as heat
 * and rubber.
 */

const W = 560;
const H = 330;
const CX = 270;
const CY = 165;
const PX = 300; // px per metre
const VPX = 200; // px per m/s
const MASS = 40; // kg
const MU = 0.7; // tyre friction
const SIDE = 0.22; // m from the centre line to each side
const WHEEL_X = [0.2, -0.2];
const TRACK_X = Array.from({ length: 11 }, (_, i) => -0.3 + i * 0.06);

/** Contact points (body frame) for a layout. */
function contacts(kind: "wheels" | "tracks") {
  const xs = kind === "wheels" ? WHEEL_X : TRACK_X;
  return xs.flatMap((x) => [
    { x, y: SIDE },
    { x, y: -SIDE },
  ]);
}

/** Power lost to sideways scraping, each contact carrying an equal share of the weight. */
export function scrubPower(kind: "wheels" | "tracks", v: number, omega: number) {
  const pts = contacts(kind);
  const n = (MASS * G) / pts.length;
  return pts.reduce((sum, p) => sum + MU * n * Math.abs(contactVelocity(v, 0, omega, p.x, p.y).y), 0);
}

export function SkidSlip({ initialOmega = 1 }: { initialOmega?: number }) {
  const [kind, setKind] = useState<"wheels" | "tracks">("wheels");
  const [v, setV] = useState(0);
  const [omega, setOmega] = useState(Number(initialOmega));
  const pts = contacts(kind);
  const power = scrubPower(kind, v, omega);
  const left = v - omega * SIDE;
  const right = v + omega * SIDE;
  // body frame → SVG: x forward = right on screen, y left = up on screen
  const S = (p: { x: number; y: number }) => ({ x: CX + p.x * PX, y: CY - p.y * PX });

  return (
    <VizFrame
      title="Turning by skidding"
      hint="Change the turn rate and speed"
      readouts={
        <>
          <Readout label="left side" value={`${left.toFixed(2)} m/s`} color={C.gradInk} />
          <Readout label="right side" value={`${right.toFixed(2)} m/s`} color={C.gradInk} />
          <Readout label="lost to scraping" value={`${power.toFixed(0)} W`} color={power > 0.5 ? C.b : C.ink} big />
        </>
      }
      controls={
        <>
          <Slider label="Turn rate ω" value={omega} min={-1.5} max={1.5} step={0.1} onChange={setOmega} format={(x) => `${x.toFixed(1)} rad/s`} />
          <Slider label="Forward speed v" value={v} min={-0.5} max={0.5} step={0.05} onChange={setV} format={(x) => `${x.toFixed(2)} m/s`} />
          <Segmented
            label="Running gear"
            options={[
              { value: "wheels", label: "Four wheels" },
              { value: "tracks", label: "Tracks" },
            ]}
            value={kind}
            onChange={setKind}
          />
        </>
      }
      caption={
        <div className="space-y-2">
          <p>
            A {MASS} kg robot on tyres with friction {MU}. Every contact patch away from the middle has to slide sideways while the
            robot turns, and sliding against friction turns motor power into heat and worn rubber.
          </p>
          <Legend
            items={[
              { color: C.grad, label: "rolling along the wheel or track", shape: "line" },
              { color: C.b, label: "sliding sideways", shape: "line" },
            ]}
          />
        </div>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A skid-steer robot from above with the sliding at each wheel">
        <line x1={CX} x2={CX} y1={14} y2={H - 14} stroke={C.line} strokeDasharray="3 5" />
        <rect x={CX - 0.25 * PX} y={CY - 0.17 * PX} width={0.5 * PX} height={0.34 * PX} rx={10} fill={C.surface} stroke={C.ink} strokeWidth={2.2} />
        <Label x={CX + 0.16 * PX} y={CY + 5} color={C.ink3} size={13}>
          front →
        </Label>
        {kind === "wheels"
          ? pts.map((p, i) => {
              const s = S(p);
              return <Wheel key={i} cx={s.x} cy={s.y} len={0.16 * PX} wid={0.06 * PX} />;
            })
          : [SIDE, -SIDE].map((y) => {
              const s = S({ x: 0, y });
              return <Wheel key={y} cx={s.x} cy={s.y} len={0.68 * PX} wid={0.07 * PX} kind="track" />;
            })}
        {pts.map((p, i) => {
          const s = S(p);
          const vc = contactVelocity(v, 0, omega, p.x, p.y);
          return (
            <g key={i}>
              {Math.abs(vc.x) > 1e-6 && <Arrow from={s} to={{ x: s.x + vc.x * VPX, y: s.y }} color={C.grad} width={kind === "tracks" ? 2 : 3} head={kind === "tracks" ? 6 : 9} />}
              {Math.abs(vc.y) > 1e-6 && <Arrow from={s} to={{ x: s.x, y: s.y - vc.y * VPX }} color={C.b} width={kind === "tracks" ? 2 : 3} head={kind === "tracks" ? 6 : 9} />}
              <circle cx={s.x} cy={s.y} r={kind === "tracks" ? 2.2 : 3} fill={C.ink} />
            </g>
          );
        })}
        <circle cx={CX} cy={CY} r={3.2} fill={C.ink} />
      </svg>
    </VizFrame>
  );
}
