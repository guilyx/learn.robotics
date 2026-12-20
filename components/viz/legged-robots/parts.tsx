"use client";

/**
 * Drawing parts shared by this chapter's visuals, so every legged robot looks the same:
 * ink legs like a kinematic diagram (open circles for joints, a solid foot), the centre of mass
 * as the usual quartered-circle symbol, ground hatched like a section, and a playback clock.
 * Coordinates are SVG units unless a prop says otherwise.
 */

import { useEffect, useRef, useState } from "react";
import { useAnimationFrame, useInView, usePrefersReducedMotion } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { rnd, type XY } from "./legged";

/** SVG path through points. */
export const pathD = (pts: XY[], close = false) =>
  pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") + (close ? " Z" : "");

/** The centre-of-mass symbol: a circle with two opposite quarters filled. */
export function ComMark({ x, y, r = 8, color = C.ink }: { x: number; y: number; r?: number; color?: string }) {
  const cx = rnd(x);
  const cy = rnd(y);
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={C.surface} stroke={color} strokeWidth={1.8} />
      <path d={`M${cx} ${cy} L${cx + r} ${cy} A${r} ${r} 0 0 0 ${cx} ${cy - r} Z`} fill={color} />
      <path d={`M${cx} ${cy} L${cx - r} ${cy} A${r} ${r} 0 0 0 ${cx} ${cy + r} Z`} fill={color} />
    </g>
  );
}

/** A two-link leg seen from the side: thigh and shin, hip and knee joints, and a foot. */
export function SideLeg({
  hip,
  knee,
  foot,
  ghost,
  width = 5,
  footColor,
}: {
  hip: XY;
  knee: XY;
  foot: XY;
  ghost?: boolean;
  width?: number;
  footColor?: string;
}) {
  const ink = ghost ? C.ink3 : C.ink;
  const pts = [hip, knee, foot].map((p) => ({ x: rnd(p.x), y: rnd(p.y) }));
  return (
    <g opacity={ghost ? 0.55 : 1}>
      <path d={pathD(pts)} fill="none" stroke={ink} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[1].x} cy={pts[1].y} r={width * 0.75} fill={C.surface} stroke={ink} strokeWidth={1.8} />
      <circle cx={pts[0].x} cy={pts[0].y} r={width * 0.85} fill={C.surface} stroke={ink} strokeWidth={1.8} />
      <circle cx={pts[2].x} cy={pts[2].y} r={width * 0.8} fill={footColor ?? ink} stroke={C.surface} strokeWidth={1.2} />
    </g>
  );
}

/**
 * A clock that runs from 0 to `duration` seconds while the visual is on screen, from when
 * `start()` is called. With reduced motion it jumps straight to the end.
 */
export function usePlayback(duration: number) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);

  useAnimationFrame(
    (dt) =>
      setT((v) => {
        const n = v + dt;
        if (n >= duration) {
          setPlaying(false);
          return duration;
        }
        return n;
      }),
    playing && inView && !reduced,
  );

  useEffect(() => {
    if (reduced && playing) {
      setT(duration);
      setPlaying(false);
    }
  }, [reduced, playing, duration]);

  return {
    ref,
    t,
    started,
    done: started && t >= duration,
    playing,
    start: () => {
      setT(0);
      setStarted(true);
      setPlaying(true);
    },
    reset: () => {
      setT(0);
      setStarted(false);
      setPlaying(false);
    },
  };
}
