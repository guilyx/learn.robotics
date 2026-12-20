"use client";

import { useState } from "react";
import { Arrow, Axes, Label, Legend, Readout, Slider, VizFrame, scaleLinear } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { Aerofoil } from "./parts";
import { ALPHA_STALL, PLANE, PLANE_WEIGHT, cl, lift } from "./flight";

/**
 * A wing section in moving air. Lift grows with the square of the airspeed and with the angle of
 * attack, until the angle gets too steep: the air peels off the top of the wing and lift collapses.
 */

const W = 560;
const H = 332;
const AX = scaleLinear([-4, 22], [340, W - 14]);
const AY = scaleLinear([-0.2, 1.5], [H - 60, 30]);
const PX_PER_N = 3.2;
const WX = 150; // wing centre
const WY = 150;

export function WingLift({ initialAlpha = 4, initialSpeed = 12 }: { initialAlpha?: number; initialSpeed?: number }) {
  const [alpha, setAlpha] = useState(Number(initialAlpha));
  const [v, setV] = useState(Number(initialSpeed));
  const L = lift(v, alpha);
  const stalled = alpha > ALPHA_STALL;
  const ratio = L / PLANE_WEIGHT;
  const verdict = Math.abs(ratio - 1) < 0.03 ? "holds its height" : ratio > 1 ? "climbs" : "sinks";

  const curve = Array.from({ length: 105 }, (_, i) => {
    const a = -4 + (i / 104) * 26;
    return `${i ? "L" : "M"}${AX(a).toFixed(1)} ${AY(cl(a)).toFixed(1)}`;
  }).join(" ");

  const a = (alpha * Math.PI) / 180;
  const flowSpeed = Math.min(1, v / 20);
  const rows = [70, 110, 190, 230];

  return (
    <VizFrame
      title="Lift from a wing"
      hint="Change the angle and the airspeed"
      readouts={
        <>
          <Readout label="lift" value={`${L.toFixed(1)} N`} color={C.a} />
          <Readout label="weight" value={`${PLANE_WEIGHT.toFixed(1)} N`} />
          <Readout label="the plane" value={stalled ? `stalled: ${verdict}` : verdict} color={verdict === "sinks" ? C.b : verdict === "climbs" ? C.good : C.ink} big />
        </>
      }
      controls={
        <>
          <Slider label="Angle of attack" value={alpha} min={-4} max={20} step={0.5} onChange={setAlpha} format={(x) => `${x.toFixed(1)}°`} />
          <Slider label="Airspeed" value={v} min={0} max={25} step={0.5} onChange={setV} format={(x) => `${x.toFixed(1)} m/s`} />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: "oncoming air and the lift it gives", shape: "line" },
            { color: C.ink, label: "weight of a 2 kg drone", shape: "line" },
            { color: C.b, label: "stall: the air leaves the top of the wing" },
          ]}
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A wing section with lift and weight arrows, next to a chart of lift coefficient against angle of attack">
        {/* oncoming air */}
        {v > 0.2 &&
          rows.map((ry) => (
            <Arrow key={ry} from={{ x: 14, y: ry }} to={{ x: 14 + 22 + 40 * flowSpeed, y: ry }} color={C.a} width={1.8} head={7} />
          ))}
        <Label x={16} y={rows[0] - 12} anchor="start" size={12} color={C.a}>
          air at {v.toFixed(1)} m/s
        </Label>
        {/* the wing, its chord line and the angle of attack */}
        {(() => {
          const le = { x: WX - 42.5 * Math.cos(a), y: WY - 42.5 * Math.sin(a) };
          const r = 44;
          const end = { x: le.x - r * Math.cos(a), y: le.y - r * Math.sin(a) };
          return (
            <g>
              <line x1={le.x - 70} x2={le.x} y1={le.y} y2={le.y} stroke={C.ink3} strokeDasharray="4 4" />
              <line x1={le.x - 70 * Math.cos(a)} x2={le.x} y1={le.y - 70 * Math.sin(a)} y2={le.y} stroke={C.ink2} strokeDasharray="2 3" />
              {Math.abs(alpha) > 0.4 && (
                <path d={`M${le.x - r} ${le.y} A${r} ${r} 0 0 ${alpha > 0 ? 1 : 0} ${end.x} ${end.y}`} fill="none" stroke={C.ink2} strokeWidth={1.5} />
              )}
              <Label x={le.x - r - 6} y={le.y + (alpha >= 0 ? -10 : 18)} anchor="end" size={12} color={C.ink2}>
                {alpha.toFixed(1)}°
              </Label>
            </g>
          );
        })()}
        <Aerofoil x={WX} y={WY} len={170} angle={a} />
        {/* separated flow when stalled */}
        {stalled &&
          [0, 1, 2].map((k) => {
            const ux = Math.cos(a);
            const uy = Math.sin(a);
            const nx = Math.sin(a);
            const ny = -Math.cos(a);
            const px = WX + ux * (18 + k * 36) + nx * (16 + k * 7);
            const py = WY + uy * (18 + k * 36) + ny * (16 + k * 7);
            return <path key={k} d={`M${px - 9} ${py} a9 9 0 1 1 9 9`} fill="none" stroke={C.b} strokeWidth={2} strokeLinecap="round" />;
          })}
        {/* forces */}
        <Arrow from={{ x: WX, y: WY }} to={{ x: WX, y: WY + PLANE_WEIGHT * PX_PER_N }} color={C.ink} width={2.6} head={10} />
        <Label x={WX + 8} y={WY + PLANE_WEIGHT * PX_PER_N - 2} anchor="start" size={12} color={C.ink2}>
          weight
        </Label>
        {L > 0.3 && <Arrow from={{ x: WX, y: WY }} to={{ x: WX, y: WY - Math.min(130, L * PX_PER_N) }} color={C.a} width={3.4} head={11} />}
        {L > 0.3 && (
          <Label x={WX + 10} y={WY - Math.min(130, L * PX_PER_N) + 12} anchor="start" size={12} weight={600} color={C.a}>
            lift{L * PX_PER_N > 130 ? " (off the scale)" : ""}
          </Label>
        )}

        {/* lift coefficient chart */}
        <rect x={AX(ALPHA_STALL)} y={AY(1.5)} width={AX(22) - AX(ALPHA_STALL)} height={AY(-0.2) - AY(1.5)} fill={mix(C.b, 0.1)} />
        <Label x={AX(18)} y={AY(1.42)} size={12} weight={600} color={C.b}>
          stall
        </Label>
        <Axes
          x={AX}
          y={AY}
          xTicks={[0, 5, 10, 15, 20]}
          yTicks={[0, 0.5, 1, 1.5]}
          xFormat={(x) => `${x}°`}
          xLabel="Angle of attack"
          yLabel="Lift coefficient"
        />
        <path d={curve} fill="none" stroke={C.ink2} strokeWidth={2} />
        <circle cx={AX(alpha)} cy={AY(cl(alpha))} r={6} fill={C.signal} stroke={C.surface} strokeWidth={2} />
        <Label x={AX(alpha)} y={AY(cl(alpha)) - 12} size={12} weight={600} color={C.signal} mono>
          {cl(alpha).toFixed(2)}
        </Label>
        <text x={14} y={H - 14} fontSize={12} fill={C.ink3}>
          Wing area {PLANE.S} m², sea-level air
        </text>
      </svg>
    </VizFrame>
  );
}
