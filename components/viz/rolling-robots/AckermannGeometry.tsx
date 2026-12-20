"use client";

import { useState } from "react";
import { Label, Legend, Readout, Segmented, Slider, VizFrame } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { CAR, ackermann, deg, rad, turnRadius } from "./rolling";
import { CarTop, TurnCentre, Wheel } from "./parts";

/**
 * Ackermann steering. For no tyre to scrub, every wheel's axle line must pass through one point,
 * the turning centre. Rear axle fixed → the centre is on the rear axle line, so the inner front
 * wheel has to turn more than the outer one. Steer both the same and the lines miss.
 */

const W = 560;
const H = 330;
const K = 38; // px per metre
const AX = W / 2; // rear axle centre on screen
const AY = 274;

/** Body point (x forward, y left) of a car facing up the screen → SVG. */
const S = (bx: number, by: number) => ({ x: AX - by * K, y: AY - bx * K });

export function AckermannGeometry({ initial = 25, showBicycle = false }: { initial?: number; showBicycle?: boolean }) {
  const [steer, setSteer] = useState(Number(initial));
  const [mode, setMode] = useState<"ackermann" | "parallel">("ackermann");
  const delta = rad(steer);
  const tw = CAR.track / 2;
  const ack = ackermann(delta, CAR.L, CAR.track);
  const angles = mode === "ackermann" ? ack : { left: delta, right: delta };
  const R = turnRadius(delta, CAR.L);
  const straight = !Number.isFinite(R);

  // where each front wheel's axle line meets the rear axle line (body y), or null if parallel
  const meet = (side: 1 | -1, a: number) => (Math.abs(a) < 1e-6 ? null : side * tw + CAR.L / Math.tan(a));
  const mL = meet(1, angles.left);
  const mR = meet(-1, angles.right);
  const inView = (by: number | null) => by !== null && Math.abs(by * K) < AX - 12;
  const centre = !straight && mode === "ackermann" ? S(0, R) : null;
  const centreVisible = centre && inView(R);

  const fl = S(CAR.L, tw);
  const fr = S(CAR.L, -tw);
  const fmt = (a: number) => `${Math.abs(deg(a)).toFixed(1)}°`;
  const inner = steer >= 0 ? "left" : "right";

  return (
    <VizFrame
      title="Where the wheels point"
      hint="Steer, then switch to parallel steering"
      readouts={
        <>
          <Readout label="left front wheel" value={fmt(angles.left)} color={C.signal} />
          <Readout label="right front wheel" value={fmt(angles.right)} color={C.signal} />
          <Readout
            label="turning radius"
            value={straight ? "∞ (straight)" : mode === "parallel" ? "none: two centres" : `${Math.abs(R).toFixed(2)} m`}
            color={mode === "parallel" && !straight ? C.b : C.ink}
            big
          />
        </>
      }
      controls={
        <>
          <Slider label="Steering angle" value={steer} min={-35} max={35} step={1} onChange={setSteer} format={(x) => `${x > 0 ? "left " : x < 0 ? "right " : ""}${Math.abs(x)}°`} />
          <Segmented
            label="Front wheels"
            options={[
              { value: "ackermann", label: "Ackermann" },
              { value: "parallel", label: "Both the same" },
            ]}
            value={mode}
            onChange={setMode}
          />
        </>
      }
      caption={
        <div className="space-y-2">
          {mode === "ackermann" ? (
            <p>
              Every axle line meets at one turning centre, so every wheel rolls on its own circle around it.
              {!straight && ` The inner (${inner}) wheel turns ${Math.abs(deg(angles[inner]) - deg(angles[inner === "left" ? "right" : "left"])).toFixed(1)}° more than the outer one.`}
            </p>
          ) : (
            <p>
              With both front wheels at the same angle, their axle lines cross the rear axle line {CAR.track} m apart. There is no single
              centre, so one front tyre has to scrub sideways all the way round the bend.
            </p>
          )}
          <Legend
            items={[
              { color: C.ink3, label: "axle lines", shape: "line" },
              { color: C.signal, label: "path of the rear axle centre", shape: "line" },
              ...(showBicycle ? [{ color: C.signal, label: "the bicycle model's single front wheel" }] : []),
            ]}
          />
        </div>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A car from above with its steering geometry and turning centre">
        {/* rear axle line, across the whole picture */}
        <line x1={0} x2={W} y1={AY} y2={AY} stroke={C.ink3} strokeWidth={1.2} strokeDasharray="3 5" />

        {/* path of the rear axle centre */}
        {centre && centreVisible && (
          <circle cx={centre.x} cy={centre.y} r={Math.abs(R) * K} fill="none" stroke={C.signal} strokeWidth={1.8} strokeDasharray="6 6" opacity={0.85} />
        )}

        {/* front axle lines out to where they meet the rear axle line */}
        {[
          { p: fl, m: mL },
          { p: fr, m: mR },
        ].map(({ p, m }, i) =>
          m === null ? null : (
            <line key={i} x1={p.x} y1={p.y} x2={S(0, m).x} y2={AY} stroke={C.ink3} strokeWidth={1.2} strokeDasharray="3 5" />
          ),
        )}
        {showBicycle && !straight && (
          <line x1={S(CAR.L, 0).x} y1={S(CAR.L, 0).y} x2={S(0, R).x} y2={AY} stroke={C.signal} strokeWidth={1.2} strokeDasharray="2 4" opacity={0.8} />
        )}

        <CarTop sx={AX} sy={AY} theta={Math.PI / 2} k={K} steerLeft={angles.left} steerRight={angles.right} />

        {showBicycle && (
          <g transform={`translate(${S(CAR.L, 0).x} ${S(CAR.L, 0).y}) rotate(-90)`}>
            <Wheel cx={0} cy={0} len={CAR.wheelLen * K} wid={CAR.wheelW * K} angle={delta} color={C.signal} fill="transparent" />
          </g>
        )}

        {/* wheel angle labels */}
        {!straight && (
          <>
            <Label x={fl.x - 22} y={fl.y + 4} anchor="end" color={C.signal} weight={600} size={13} mono>
              {fmt(angles.left)}
            </Label>
            <Label x={fr.x + 22} y={fr.y + 4} anchor="start" color={C.signal} weight={600} size={13} mono>
              {fmt(angles.right)}
            </Label>
          </>
        )}

        {/* the turning centre, or the two places the lines miss by */}
        {mode === "ackermann" && centre && centreVisible && <TurnCentre x={centre.x} y={centre.y} anchor={R > 0 ? "start" : "end"} />}
        {mode === "parallel" && mL !== null && mR !== null && inView(mL) && inView(mR) && (
          <g>
            <line x1={S(0, mL).x} x2={S(0, mR).x} y1={AY} y2={AY} stroke={C.b} strokeWidth={5} strokeLinecap="round" />
            {[mL, mR].map((m, i) => (
              <circle key={i} cx={S(0, m).x} cy={AY} r={4.5} fill={C.b} />
            ))}
            <Label x={(S(0, mL).x + S(0, mR).x) / 2} y={AY + 24} color={C.b} weight={600} size={12}>
              no single centre
            </Label>
          </g>
        )}
        {!straight && !centreVisible && mode === "ackermann" && (
          <Label x={12} y={20} anchor="start" color={C.ink3} size={12}>
            {`The turning centre is ${Math.abs(R).toFixed(1)} m to the ${R > 0 ? "left" : "right"}, off the picture`}
          </Label>
        )}
        <Label x={AX + (R > 0 || straight ? 56 : -56)} y={AY + 20} anchor={R > 0 || straight ? "start" : "end"} color={C.ink3} size={12}>
          rear axle line
        </Label>
      </svg>
    </VizFrame>
  );
}
