"use client";

import { useRef, useState } from "react";
import { Axes, Label, Readout, Slider, VizFrame, clamp, scaleLinear, useReadableFontSize, useSvgDrag } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";

/**
 * Two cameras a baseline B apart, seen from above. Drag the point: it lands at a different
 * column in each image, and the shift (disparity) gives its depth, Z = f·B/d. Pixels are
 * whole numbers, so d can be off by about a pixel: the violet patch is everywhere the point
 * could really be. The plot shows how that error grows with distance.
 */

const W = 560;
const H = 360;
const F = 200; // focal length, px
const WIDTH = 320; // image width, px
const CXP = WIDTH / 2;
const PX = 56; // pixels per metre in the top view (both axes)
const TX = scaleLinear([-2.1, 2.1], [14, 14 + 4.2 * PX]);
const TZ = scaleLinear([-0.3, 5.45], [H - 14, H - 14 - 5.75 * PX]);
const STRIP = { x0: 290, x1: 546, h: 22 };
const U = scaleLinear([0, WIDTH], [STRIP.x0, STRIP.x1]);
const STRIP_Y = [44, 108];
const PZ = scaleLinear([0, 5.4], [322, 546]);
const PE = scaleLinear([0, 1], [318, 186]);

type P = { x: number; z: number };

function triangulate(uL: number, uR: number, B: number) {
  const d = uL - uR;
  if (d <= 0) return null;
  const z = (F * B) / d;
  return { x: ((uL - CXP) * z) / F - B / 2, z };
}

export function StereoDepth({ initialBaseline = 0.3 }: { initialBaseline?: number }) {
  const [B, setB] = useState(Number(initialBaseline));
  const [p, setP] = useState<P>({ x: -0.3, z: 4.2 });
  const svg = useRef<SVGSVGElement>(null);

  const keepInView = (q: P, base: number): P => {
    const z = clamp(q.z, 0.7, 5.2);
    const lim = 0.76 * z - base / 2;
    return { z, x: clamp(q.x, -lim, lim) };
  };
  const [textRef, fs] = useReadableFontSize<SVGTextElement>(11, 16);
  const drag = useSvgDrag(svg, (pt) => setP(keepInView({ x: TX.invert(pt.x), z: TZ.invert(pt.y) }, B)));
  const pt = keepInView(p, B);

  const uL = CXP + (F * (pt.x + B / 2)) / pt.z;
  const uR = CXP + (F * (pt.x - B / 2)) / pt.z;
  const mL = Math.round(uL);
  const mR = Math.round(uR);
  const d = mL - mR;
  const est = triangulate(mL, mR, B);
  const near = (F * B) / (d + 1);
  const far = d > 1 ? (F * B) / (d - 1) : Infinity;
  const corners = [
    triangulate(mL + 0.5, mR - 0.5, B),
    triangulate(mL + 0.5, mR + 0.5, B),
    triangulate(mL - 0.5, mR + 0.5, B),
    triangulate(mL - 0.5, mR - 0.5, B),
  ];
  const cam = (side: -1 | 1) => ({ x: (side * B) / 2, z: 0 });

  // error curve: half the spread of depths for ±1 px, at each true distance
  const curve: string[] = [];
  for (let i = 0; i <= 120; i++) {
    const z = 0.2 + (i / 120) * 5.2;
    const dd = (F * B) / z;
    const half = dd > 1 ? ((F * B) / (dd - 1) - (F * B) / (dd + 1)) / 2 : 9;
    curve.push(`${i ? "L" : "M"}${PZ(z).toFixed(1)} ${PE(Math.min(1.05, half)).toFixed(1)}`);
  }
  const halfNow = Number.isFinite(far) ? (far - near) / 2 : 9;
  const fmt = (z: number) => (Number.isFinite(z) ? `${z.toFixed(2)} m` : "∞");

  return (
    <VizFrame
      title="Depth from two cameras"
      hint="Drag the point"
      readouts={
        <>
          <Readout label="disparity d" value={`${d} px`} color={C.a} />
          <Readout label="depth f·B/d" value={est ? fmt(est.z) : "∞"} color={C.signal} big />
          <Readout label="if d is off by 1 px" value={`${fmt(near)} to ${fmt(far)}`} color={C.violet} />
        </>
      }
      controls={
        <Slider
          label="Baseline B (distance between the cameras)"
          value={B}
          min={0.1}
          max={0.6}
          step={0.05}
          onChange={setB}
          format={(v) => `${v.toFixed(2)} m`}
        />
      }
      caption={`Both cameras: ${WIDTH} pixels wide, focal length ${F} px. The true point is ink; the orange ring is where the robot computes it to be; the violet band is everywhere it could be if each image is off by half a pixel.`}
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Two cameras seeing one point, with the disparity between their images">
        {/* top view grid */}
        {[1, 2, 3, 4, 5].map((z) => (
          <g key={z}>
            <line x1={TX(-2.1)} x2={TX(2.1)} y1={TZ(z)} y2={TZ(z)} stroke={C.line} />
            <text x={TX(-2.1) + 2} y={TZ(z) - 4} fontSize={fs} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
              {z} m
            </text>
          </g>
        ))}

        {/* uncertainty band along the ray, then the exact patch */}
        {est && (
          <line
            x1={TX((est.x * near) / est.z)}
            y1={TZ(near)}
            x2={TX((est.x * Math.min(far, 5.45)) / est.z)}
            y2={TZ(Math.min(far, 5.45))}
            stroke={mix(C.violet, 0.45)}
            strokeWidth={8}
            strokeLinecap="round"
          />
        )}
        {corners.every(Boolean) && (
          <path
            d={corners.map((c, k) => `${k ? "L" : "M"}${TX(c!.x).toFixed(1)} ${TZ(Math.min(c!.z, 5.45)).toFixed(1)}`).join(" ") + " Z"}
            fill={mix(C.violet, 0.3)}
            stroke={C.violet}
            strokeWidth={1.2}
          />
        )}

        {/* rays */}
        {([-1, 1] as const).map((s) => (
          <line key={s} x1={TX(cam(s).x)} y1={TZ(0)} x2={TX(pt.x)} y2={TZ(pt.z)} stroke={C.a} strokeWidth={1.4} />
        ))}

        {/* cameras */}
        {([-1, 1] as const).map((s) => (
          <path
            key={`cam${s}`}
            d={`M${TX(cam(s).x) - 4} ${TZ(0) + 9} L${TX(cam(s).x) + 4} ${TZ(0) + 9} L${TX(cam(s).x) + 2} ${TZ(0)} L${TX(cam(s).x) - 2} ${TZ(0)} Z`}
            fill={C.ink}
          />
        ))}
        <Label x={TX(0)} y={TZ(0) + 22} color={C.ink2} size={fs}>
          {`B = ${B.toFixed(2)} m`}
        </Label>

        {/* estimate and truth */}
        {est && est.z < 5.45 && <circle cx={TX(est.x)} cy={TZ(est.z)} r={9} fill="none" stroke={C.signal} strokeWidth={2.2} />}
        <g {...drag.handlers}>
          <circle cx={TX(pt.x)} cy={TZ(pt.z)} r={18} fill="transparent" />
          <circle cx={TX(pt.x)} cy={TZ(pt.z)} r={drag.dragging ? 6.5 : 5.5} fill={C.ink} stroke={C.surface} strokeWidth={1.5} />
        </g>

        {/* the two images */}
        {[
          { name: "left image", u: uL, m: mL, ghost: null as number | null },
          { name: "right image", u: uR, m: mR, ghost: mL },
        ].map((s, k) => (
          <g key={s.name}>
            <text x={STRIP.x0} y={STRIP_Y[k] - 8} fontSize={fs} fill={C.ink2}>
              {s.name}
            </text>
            <rect x={STRIP.x0} y={STRIP_Y[k]} width={STRIP.x1 - STRIP.x0} height={STRIP.h} fill={C.surface2} stroke={C.lineStrong} />
            <line x1={U(CXP)} x2={U(CXP)} y1={STRIP_Y[k]} y2={STRIP_Y[k] + STRIP.h} stroke={C.lineStrong} strokeDasharray="2 3" />
            {s.ghost !== null && (
              <>
                <line x1={U(s.ghost)} x2={U(s.ghost)} y1={STRIP_Y[0] + STRIP.h / 2} y2={STRIP_Y[k] + STRIP.h / 2} stroke={C.a} strokeDasharray="2 3" />
                <circle cx={U(s.ghost)} cy={STRIP_Y[k] + STRIP.h / 2} r={4.5} fill="none" stroke={C.a} strokeWidth={1.4} />
                <line x1={U(s.m)} x2={U(s.ghost)} y1={STRIP_Y[k] + STRIP.h + 6} y2={STRIP_Y[k] + STRIP.h + 6} stroke={C.a} strokeWidth={2} />
                <Label x={(U(s.m) + U(s.ghost)) / 2} y={STRIP_Y[k] + STRIP.h + 8 + fs} color={C.a} weight={700} size={fs * 1.05}>
                  {`d = ${d} px`}
                </Label>
              </>
            )}
            <circle cx={U(s.m)} cy={STRIP_Y[k] + STRIP.h / 2} r={5} fill={C.a} stroke={C.surface} strokeWidth={1.5} />
            <text x={STRIP.x1} y={STRIP_Y[k] - 8} textAnchor="end" fontSize={fs} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
              {`u = ${s.m}`}
            </text>
          </g>
        ))}

        {/* error vs distance */}
        <Axes x={PZ} y={PE} xTicks={[0, 1, 2, 3, 4, 5]} yTicks={[0, 0.5, 1]} />
        <text ref={textRef} x={PZ(0)} y={PE(1) - 12} fontSize={fs} fill={C.ink2}>
          depth error (m)
        </text>
        <text x={PZ(5.4)} y={H - 3} textAnchor="end" fontSize={fs} fill={C.ink2}>
          distance (m)
        </text>
        <path d={curve.join(" ")} fill="none" stroke={C.violet} strokeWidth={2.4} />
        {halfNow < 1.05 && (
          <>
            <line x1={PZ(pt.z)} x2={PZ(pt.z)} y1={PE(0)} y2={PE(halfNow)} stroke={C.violet} strokeDasharray="2 3" />
            <circle cx={PZ(pt.z)} cy={PE(halfNow)} r={5} fill={C.violet} stroke={C.surface} strokeWidth={1.5} />
          </>
        )}
      </svg>
    </VizFrame>
  );
}
