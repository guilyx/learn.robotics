"use client";

import { useRef, useState } from "react";
import { Label, Legend, Readout, Slider, VizFrame, clamp, scaleLinear, useReadableFontSize, useSvgDrag } from "@/components/viz/kit";
import { C, withAlpha } from "@/lib/palette";
import { fuse, gaussPath, gaussPeak } from "./estimation";

/**
 * Two range sensors read the same wall. Each reading is a bell curve: its centre is the
 * reading, its width the sensor's noise. Fusing them (multiplying the curves) gives a
 * narrower curve between the two, pulled towards the more trusted sensor.
 */

const W = 560;
const H = 318;
const LO = 1.75;
const HI = 2.25;
const X = scaleLinear([LO, HI], [24, 536]);
const BASE = 262;
const TOP = 40;

export function FuseGaussians({
  a = 2.06,
  b = 1.99,
  sigmaA = 4,
  sigmaB = 2,
}: {
  a?: number;
  b?: number;
  sigmaA?: number;
  sigmaB?: number;
}) {
  const [mA, setMA] = useState(Number(a));
  const [mB, setMB] = useState(Number(b));
  const [sA, setSA] = useState(Number(sigmaA));
  const [sB, setSB] = useState(Number(sigmaB));
  const svg = useRef<SVGSVGElement>(null);
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11);
  const k = fs / 11;

  const f = fuse(mA, sA / 100, mB, sB / 100);
  const peaks = [gaussPeak(sA / 100), gaussPeak(sB / 100), gaussPeak(f.sigma)];
  const Y = scaleLinear([0, Math.max(...peaks) * 1.12], [BASE, TOP]);

  const toMean = (px: number) => Math.round(clamp(X.invert(px), LO + 0.02, HI - 0.02) * 200) / 200;
  const dragA = useSvgDrag(svg, (p) => setMA(toMean(p.x)));
  const dragB = useSvgDrag(svg, (p) => setMB(toMean(p.x)));

  const wA = 1 - f.k; // weight on A in the fused mean
  const handle = (m: number, s: number, label: string, drag: ReturnType<typeof useSvgDrag>, dashed: boolean) => {
    const py = Y(gaussPeak(s / 100));
    return (
      <g {...drag.handlers}>
        <line x1={X(m)} x2={X(m)} y1={py} y2={BASE} stroke={C.a} strokeWidth={1} strokeDasharray={dashed ? "3 3" : undefined} />
        <circle cx={X(m)} cy={BASE} r={16} fill="transparent" />
        <circle cx={X(m)} cy={BASE} r={7} fill={C.a} stroke={C.surface} strokeWidth={2} />
        <circle cx={X(m)} cy={py} r={16} fill="transparent" />
        <Label x={X(m)} y={py - 10} color={C.a} weight={600} size={13 * k}>
          {label}
        </Label>
      </g>
    );
  };

  return (
    <VizFrame
      title="Fuse two readings"
      hint="Drag the blue dots, change the widths"
      readouts={
        <>
          <Readout label="fused" value={`${f.mean.toFixed(3)} m ± ${(f.sigma * 100).toFixed(2)} cm`} color={C.signal} big />
          <Readout label="weights" value={`A ${Math.round(wA * 100)}% · B ${Math.round(f.k * 100)}%`} />
        </>
      }
      controls={
        <>
          <Slider label="Sensor A's noise σ" value={sA} min={1} max={8} step={0.5} onChange={setSA} format={(v) => `${v.toFixed(1)} cm`} color={C.a} />
          <Slider label="Sensor B's noise σ" value={sB} min={1} max={8} step={0.5} onChange={setSB} format={(v) => `${v.toFixed(1)} cm`} color={C.a} />
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: `A reads ${mA.toFixed(3)} m (dashed)`, shape: "line" },
            { color: C.a, label: `B reads ${mB.toFixed(3)} m (solid)`, shape: "line" },
            { color: C.signal, label: "fused estimate", shape: "line" },
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Two sensor readings drawn as bell curves and their fused estimate">
          <g ref={fsRef} />
        {/* axis */}
        {[1.8, 1.9, 2.0, 2.1, 2.2].map((v) => (
          <g key={v}>
            <line x1={X(v)} x2={X(v)} y1={TOP - 10} y2={BASE} stroke={C.line} />
            <text x={X(v)} y={BASE + 8 + fs} textAnchor="middle" fontSize={fs} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
              {v.toFixed(1)}
            </text>
          </g>
        ))}
        <line x1={X(LO)} x2={X(HI)} y1={BASE} y2={BASE} stroke={C.lineStrong} />
        <text x={W / 2} y={BASE + 14 + fs + 12 * k} textAnchor="middle" fontSize={12 * k} fill={C.ink2}>
          Distance to the wall (m)
        </text>

        <path d={gaussPath(mA, sA / 100, X, Y, LO, HI, true)} fill={withAlpha(C.a, 0.06)} stroke="none" />
        <path d={gaussPath(mA, sA / 100, X, Y, LO, HI)} fill="none" stroke={C.a} strokeWidth={2} strokeDasharray="6 4" />
        <path d={gaussPath(mB, sB / 100, X, Y, LO, HI, true)} fill={withAlpha(C.a, 0.1)} stroke="none" />
        <path d={gaussPath(mB, sB / 100, X, Y, LO, HI)} fill="none" stroke={C.a} strokeWidth={2} />
        <path d={gaussPath(f.mean, f.sigma, X, Y, LO, HI, true)} fill={withAlpha(C.signal, 0.14)} stroke="none" />
        <path d={gaussPath(f.mean, f.sigma, X, Y, LO, HI)} fill="none" stroke={C.signal} strokeWidth={2.6} />
        <line x1={X(f.mean)} x2={X(f.mean)} y1={Y(gaussPeak(f.sigma))} y2={BASE} stroke={C.signal} strokeWidth={1.5} />
        <Label x={X(f.mean)} y={Y(gaussPeak(f.sigma)) - 10} color={C.signal} weight={600} size={13 * k}>
          fused
        </Label>

        {handle(mA, sA, "A", dragA, true)}
        {handle(mB, sB, "B", dragB, false)}
      </svg>
    </VizFrame>
  );
}
