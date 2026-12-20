"use client";

import { useRef, useState } from "react";
import { Arrow, Label, Readout, Segmented, Slider, VizFrame, useSvgDrag } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { QuadSide } from "./parts";
import { G } from "./flight";

/**
 * All four propellers push along the craft's own "up". To push sideways, the whole craft has to
 * tilt. Drag the tip of the thrust arrow (or use the slider) and watch the thrust split into a part
 * that holds the craft up and a part that pushes it sideways.
 */

const W = 560;
const H = 330;
const CX = 250;
const CY = 196;
const PX_PER_G = 108; // arrow length for a thrust equal to the weight (per kg)
const MAX_TILT = 45;

type Mode = "same" | "hold";

export function TiltVector({ initialTilt = 20 }: { initialTilt?: number }) {
  const [tilt, setTilt] = useState(Number(initialTilt)); // degrees, + leans right
  const [mode, setMode] = useState<Mode>("same");
  const svgRef = useRef<SVGSVGElement>(null);

  const t = (tilt * Math.PI) / 180;
  const thrust = mode === "same" ? G : G / Math.cos(t); // per kg, in m/s²
  const side = thrust * Math.sin(t);
  const up = thrust * Math.cos(t) - G;
  const len = (thrust / G) * PX_PER_G;
  const tip = { x: CX + Math.sin(t) * len, y: CY - Math.cos(t) * len };
  const corner = { x: CX, y: CY - Math.cos(t) * len };

  const drag = useSvgDrag(svgRef, (p) => {
    const a = (Math.atan2(p.x - CX, CY - p.y) * 180) / Math.PI;
    setTilt(Math.round(Math.max(-MAX_TILT, Math.min(MAX_TILT, a))));
  });

  return (
    <VizFrame
      title="Tilt to move"
      hint="Drag the arrow tip"
      readouts={
        <>
          <Readout label="thrust" value={`${Math.round((thrust / G) * 100)}% of the weight`} color={C.signal} />
          <Readout
            label="sideways"
            value={Math.abs(side) < 0.005 ? "none" : `${Math.abs(side).toFixed(2)} m/s² to the ${side > 0 ? "right" : "left"}`}
            color={C.gradInk}
          />
          <Readout
            label="height"
            value={Math.abs(up) < 0.005 ? "holds" : `sinks at ${Math.abs(up).toFixed(2)} m/s²`}
            color={Math.abs(up) < 0.005 ? C.good : C.b}
          />
        </>
      }
      controls={
        <>
          <Slider
            label="Tilt"
            value={tilt}
            min={-MAX_TILT}
            max={MAX_TILT}
            step={1}
            onChange={setTilt}
            format={(v) => (v === 0 ? "level" : `${Math.abs(v)}° ${v > 0 ? "right" : "left"}`)}
          />
          <Segmented
            label="Total thrust"
            options={[
              { value: "same" as Mode, label: "Same as hover" },
              { value: "hold" as Mode, label: "Enough to hold height" },
            ]}
            value={mode}
            onChange={setMode}
          />
        </>
      }
      caption="Seen from behind. The thrust (orange) always points along the craft's own up. Its upright part holds the craft up; its sideways part pushes it sideways."
    >
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A tilted quadrotor with its thrust split into an upright and a sideways part">
        <line x1={20} x2={W - 20} y1={H - 14} y2={H - 14} stroke={C.lineStrong} />
        {/* weight */}
        <Arrow from={{ x: CX, y: CY }} to={{ x: CX, y: CY + PX_PER_G }} color={C.ink} width={2.6} head={10} />
        <Label x={CX + 10} y={CY + PX_PER_G - 6} anchor="start" size={12} color={C.ink2}>
          weight
        </Label>
        {/* components */}
        {Math.abs(tilt) > 0 && (
          <>
            <line x1={CX} y1={CY} x2={corner.x} y2={corner.y} stroke={C.ink2} strokeWidth={2} strokeDasharray="5 4" />
            <Arrow from={corner} to={{ x: tip.x, y: corner.y }} color={C.grad} width={3} head={10} />
            {Math.abs(tip.x - CX) > 40 && (
              <Label x={(corner.x + tip.x) / 2} y={corner.y + 20} size={12} weight={600} color={C.gradInk}>
                sideways
              </Label>
            )}
          </>
        )}
        <Label x={CX + (tilt >= 0 ? -10 : 10)} y={CY - 0.5 * Math.cos(t) * len} anchor={tilt >= 0 ? "end" : "start"} size={12} color={C.ink2}>
          holds it up
        </Label>
        <line x1={CX - 200} x2={CX + 200} y1={CY - PX_PER_G} y2={CY - PX_PER_G} stroke={C.a} strokeDasharray="3 4" />
        <Label x={CX - 200} y={CY - PX_PER_G - 7} anchor="start" size={12} color={C.a}>
          enough to hold height
        </Label>
        <QuadSide x={CX} y={CY} phi={-t} span={56} />
        <Arrow from={{ x: CX, y: CY }} to={tip} color={C.signal} width={3.4} head={12} />
        {/* drag handle */}
        <circle cx={tip.x} cy={tip.y} r={15} fill={C.signal} fillOpacity={0.12} stroke={C.signal} strokeWidth={1.5} {...drag.handlers} />
        <Label x={tip.x + (tilt >= 0 ? 20 : -20)} y={tip.y - 10} anchor={tilt >= 0 ? "start" : "end"} size={12} weight={600} color={C.signal}>
          thrust
        </Label>
      </svg>
    </VizFrame>
  );
}
