"use client";

import { useRef, useState } from "react";
import { Arrow, FrameAxes, Label, Readout, Slider, VizFrame, clamp, scaleLinear, useSvgDrag } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { arcPath, fmt, fmtP, rot } from "./maths";
import { MatrixView } from "./MatrixView";

/**
 * Turning a frame by θ. The tips of its x and y axes land at the two columns of the rotation
 * matrix, and a point fixed in the frame rides along: R p = p.x × (x column) + p.y × (y column).
 */

const S = 340; // the drawing is square
const PAD = 16;
const SPAN = 1.9; // metres from the centre to each edge
const PX = (S - 2 * PAD) / (2 * SPAN);
const X = scaleLinear([-SPAN, SPAN], [PAD, S - PAD]);
const Y = scaleLinear([-SPAN, SPAN], [S - PAD, PAD]);

export function RotationDial({ theta0 = 30, px0 = 1.2, py0 = 0.8 }: { theta0?: number; px0?: number; py0?: number }) {
  const [deg, setDeg] = useState(Number(theta0));
  const [p, setP] = useState({ x: Number(px0), y: Number(py0) });
  const svg = useRef<SVGSVGElement>(null);
  const th = (deg * Math.PI) / 180;
  const c = Math.cos(th);
  const s = Math.sin(th);

  // Dragging the point moves it within the turned frame.
  const drag = useSvgDrag(svg, (q) => {
    const w = { x: clamp(X.invert(q.x), -1.8, 1.8), y: clamp(Y.invert(q.y), -1.8, 1.8) };
    const local = rot(w, -th);
    setP({ x: Math.round(local.x * 10) / 10, y: Math.round(local.y * 10) / 10 });
  });

  const pw = rot(p, th);
  const elbow = { x: c * p.x, y: s * p.x };
  const xTip = { x: c, y: s };
  const yTip = { x: -s, y: c };
  const O = { x: X(0), y: Y(0) };

  return (
    <VizFrame
      title="Turning a frame"
      hint="Turn the frame · drag the blue point"
      readouts={
        <>
          <Readout label="θ" value={`${deg.toFixed(0)}°`} color={C.signal} big />
          <Readout label="p in the frame" value={fmtP(p, 1)} color={C.a} />
          <Readout label="p after turning" value={fmtP(pw)} color={C.ink} />
        </>
      }
      controls={
        <Slider label="Turn the frame by θ" value={deg} min={-180} max={180} step={1} onChange={setDeg} format={(v) => `${v.toFixed(0)}°`} />
      }
    >
      <div className="grid items-center gap-x-4 gap-y-2 px-2 pb-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5">
        <svg ref={svg} viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-[420px] select-none" role="img" aria-label="A frame turned by an angle theta, with a point riding along and its axes landing on the unit circle">
          {[-1.5, -1, -0.5, 0.5, 1, 1.5].map((g) => (
            <g key={g}>
              <line x1={X(g)} x2={X(g)} y1={Y(-SPAN)} y2={Y(SPAN)} stroke={C.line} />
              <line y1={Y(g)} y2={Y(g)} x1={X(-SPAN)} x2={X(SPAN)} stroke={C.line} />
            </g>
          ))}
          <line x1={X(-SPAN)} x2={X(SPAN)} y1={O.y} y2={O.y} stroke={C.lineStrong} />
          <line y1={Y(-SPAN)} y2={Y(SPAN)} x1={O.x} x2={O.x} stroke={C.lineStrong} />
          <circle cx={O.x} cy={O.y} r={PX} fill="none" stroke={C.ink3} strokeDasharray="3 4" />
          <Label x={X(0.72)} y={Y(-0.82)} color={C.ink3} size={11}>
            radius 1
          </Label>

          {/* the frame before turning */}
          <FrameAxes x={O.x} y={O.y} length={PX} muted labels={["", ""]} width={1.6} />

          {/* the turn */}
          {Math.abs(deg) > 2 && <path d={arcPath(O.x, O.y, 30, 0, th)} fill="none" stroke={C.signal} strokeWidth={2} />}
          {Math.abs(deg) > 12 && (
            <Label x={O.x + Math.cos(th / 2) * 44} y={O.y - Math.sin(th / 2) * 44 + 4} color={C.signal} weight={600}>
              θ
            </Label>
          )}

          {/* the point before turning, and its path */}
          <circle cx={X(p.x)} cy={Y(p.y)} r={4.5} fill="none" stroke={C.ink3} strokeWidth={1.5} strokeDasharray="2 2" />
          {Math.abs(deg) > 2 && Math.hypot(p.x, p.y) > 0.2 && (
            <path d={arcPath(O.x, O.y, Math.hypot(p.x, p.y) * PX, Math.atan2(p.y, p.x), Math.atan2(p.y, p.x) + th)} fill="none" stroke={C.grad} strokeWidth={2} strokeDasharray="4 4" />
          )}

          {/* recipe: p.x along the turned x axis, then p.y along the turned y axis */}
          <line x1={O.x} y1={O.y} x2={X(elbow.x)} y2={Y(elbow.y)} stroke={C.axisX} strokeWidth={1.6} strokeDasharray="4 4" />
          <line x1={X(elbow.x)} y1={Y(elbow.y)} x2={X(pw.x)} y2={Y(pw.y)} stroke={C.axisY} strokeWidth={1.6} strokeDasharray="4 4" />

          {/* the turned frame: its axis tips sit on the unit circle */}
          <Arrow from={O} to={{ x: X(xTip.x), y: Y(xTip.y) }} color={C.axisX} width={2.6} head={9} />
          <Arrow from={O} to={{ x: X(yTip.x), y: Y(yTip.y) }} color={C.axisY} width={2.6} head={9} />
          <circle cx={O.x} cy={O.y} r={3.4} fill={C.ink} />
          <Label x={X(xTip.x * 1.24)} y={Y(xTip.y * 1.24) + 4} color={C.axisX} weight={700} mono>
            x
          </Label>
          <Label x={X(yTip.x * 1.24)} y={Y(yTip.y * 1.24) + 4} color={C.axisY} weight={700} mono>
            y
          </Label>

          <g {...drag.handlers}>
            <circle cx={X(pw.x)} cy={Y(pw.y)} r={16} fill="transparent" />
            <circle cx={X(pw.x)} cy={Y(pw.y)} r={drag.dragging ? 8 : 6.5} fill={C.a} stroke={C.surface} strokeWidth={2} />
          </g>
          <Label x={X(pw.x) + 12} y={Y(pw.y) - 10} anchor="start" color={C.a} weight={700}>
            p
          </Label>
        </svg>

        <div className="flex flex-col gap-3 text-sm text-ink-2 sm:min-w-[210px]">
          <MatrixView
            label="R(θ) ="
            values={[
              [c, -s],
              [s, c],
            ]}
            colColors={[C.axisX, C.axisY]}
            captions={[
              { text: "x axis", color: C.axisX },
              { text: "y axis", color: C.axisY },
            ]}
          />
          <p className="leading-snug">
            The columns are where the <span style={{ color: C.axisX }}>x</span> and <span style={{ color: C.axisY }}>y</span> axes land.
          </p>
          <div className="font-mono text-[13px] leading-relaxed tabular-nums">
            <div>R p =</div>
            <div>
              <span style={{ color: C.a }}>{fmt(p.x, 1)}</span> × <span style={{ color: C.axisX }}>({fmt(c)}, {fmt(s)})</span>
            </div>
            <div>
              + <span style={{ color: C.a }}>{fmt(p.y, 1)}</span> × <span style={{ color: C.axisY }}>({fmt(-s)}, {fmt(c)})</span>
            </div>
            <div className="text-ink">= {fmtP(pw)}</div>
          </div>
        </div>
      </div>
    </VizFrame>
  );
}
