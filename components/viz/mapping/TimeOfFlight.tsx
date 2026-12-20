"use client";

import { useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Obstacle,
  Readout,
  VizButton,
  VizFrame,
  clamp,
  scaleLinear,
  useReadableFontSize,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * Time of flight: a lidar fires a pulse at a wall and times the echo. Drag the wall, fire, and read
 * the round-trip time. The animation is slowed down 100 million times (1 ns takes 0.1 s).
 */

const W = 560;
const H = 170;
const X = scaleLinear([-0.3, 8.6], [20, W - 20]);
const Y0 = 78; // beam height
const C_LIGHT = 0.299792458; // metres per nanosecond
const SLOW = 0.1; // seconds of animation per nanosecond

export function TimeOfFlight({ initial = 5 }: { initial?: number }) {
  const [d, setD] = useState(Number(initial));
  const [t, setT] = useState(0); // animation time in ns
  const [firing, setFiring] = useState(false);
  const [measured, setMeasured] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12);
  const roundTrip = (2 * d) / C_LIGHT;

  const drag = useSvgDrag(svg, (p) => {
    setD(Math.round(clamp(X.invert(p.x), 0.5, 8) * 10) / 10);
    setFiring(false);
    setMeasured(null);
    setT(0);
  });

  useAnimationFrame((rawDt) => {
    // the first frame's dt can come out slightly negative; never run time backwards
    const dt = Math.max(0, rawDt);
    setT((v) => {
      const n = v + dt / SLOW;
      if (n >= roundTrip) {
        setFiring(false);
        setMeasured(roundTrip);
        return roundTrip;
      }
      return n;
    });
  }, firing && inView);

  const fire = () => {
    if (reduced) {
      setT(roundTrip);
      setMeasured(roundTrip);
      return;
    }
    setMeasured(null);
    setT(0);
    setFiring(true);
  };

  // pulse position: out to the wall, then back
  const travelled = t * C_LIGHT;
  const going = travelled <= d;
  const px = going ? travelled : 2 * d - travelled;
  const pulseLen = 0.35;
  const tail = going ? Math.max(0, px - pulseLen) : Math.min(d, px + pulseLen);
  const showPulse = firing && t > 0;

  return (
    <VizFrame
      title="Timing an echo"
      hint="Drag the wall · fire the laser"
      readouts={
        <>
          <Readout label="wall at" value={`${d.toFixed(1)} m`} color={C.ink} />
          <Readout label="clock" value={`${t.toFixed(1)} ns`} color={C.ink2} />
          <Readout
            label="round trip"
            value={measured === null ? "fire to measure" : `${measured.toFixed(1)} ns`}
            color={measured === null ? C.ink3 : C.a}
            big
          />
        </>
      }
      controls={
        <div className="flex items-end gap-2">
          <VizButton variant="primary" onClick={fire} disabled={firing}>
            Fire the laser
          </VizButton>
        </div>
      }
      caption="Slow motion: 1 nanosecond (ns) here takes 0.1 s. Light covers about 30 cm per nanosecond."
    >
      <div ref={box}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A laser pulse travelling to a wall and back">
          <g ref={fsRef} />
          <HatchDefs id={ids.hatch} />
          {/* distance ruler */}
          <line x1={X(0)} x2={X(8.4)} y1={Y0 + 44} y2={Y0 + 44} stroke={C.lineStrong} />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((m) => (
            <g key={m}>
              <line x1={X(m)} x2={X(m)} y1={Y0 + 44} y2={Y0 + 49} stroke={C.lineStrong} />
              <text x={X(m)} y={Y0 + 52 + fs} textAnchor="middle" fontSize={fs - 1} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
                {m} m
              </text>
            </g>
          ))}
          {/* the lidar */}
          <rect x={X(0) - 18} y={Y0 - 14} width={18} height={28} rx={4} fill={C.surface} stroke={C.ink} strokeWidth={2} />
          <circle cx={X(0) - 3} cy={Y0} r={4} fill={C.a} />
          <Label x={X(0) - 9} y={Y0 - 22} color={C.ink2} size={fs}>
            lidar
          </Label>
          {/* beam path, faint */}
          <line x1={X(0)} x2={X(d)} y1={Y0} y2={Y0} stroke={C.a} strokeOpacity={0.25} strokeDasharray="3 4" />
          {showPulse && (
            <line x1={X(tail)} x2={X(px)} y1={Y0} y2={Y0} stroke={C.a} strokeWidth={5} strokeLinecap="round" />
          )}
          {measured !== null && (
            <Label x={(X(0) + X(d)) / 2} y={Y0 - 12} color={C.a} weight={600} size={fs}>
              {`there and back: ${(2 * d).toFixed(1)} m`}
            </Label>
          )}
          {/* the wall, draggable */}
          <g {...drag.handlers}>
            <rect x={X(d) - 14} y={Y0 - 52} width={40} height={96} fill="transparent" />
            <Obstacle x={X(d)} y={Y0 - 44} width={14} height={80} hatchId={ids.hatch} />
            <circle cx={X(d) + 7} cy={Y0 - 52} r={drag.dragging ? 7 : 6} fill={C.ink} stroke={C.surface} strokeWidth={2} />
          </g>
          <Label x={X(d) + 7} y={Y0 - 62} color={C.ink2} size={fs}>
            wall
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}
