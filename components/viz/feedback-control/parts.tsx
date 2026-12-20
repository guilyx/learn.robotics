"use client";

/**
 * Drawing parts shared by this chapter's visuals: the cart on its ramp (side view), a playback
 * clock for simulations that are computed up front, and a few plot helpers.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Arrow,
  Label,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";

/* ───────────── Playback ───────────── */

/**
 * A clock that runs from 0 to `duration` seconds while the visual is on screen, and restarts
 * whenever `resetKey` changes. With reduced motion it jumps straight to the end.
 */
export function usePlayback(
  duration: number,
  resetKey: unknown,
  { autoplay = true }: { autoplay?: boolean } = {},
) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(autoplay);

  useEffect(() => {
    setT(0);
    setPlaying(true);
  }, [resetKey]);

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

  const done = reduced || t >= duration;
  return {
    ref,
    t: reduced ? duration : t,
    done,
    playing: playing && !reduced,
    toggle: () => {
      if (t >= duration) setT(0);
      setPlaying((p) => !p);
    },
    restart: () => {
      setT(0);
      setPlaying(true);
    },
  };
}

/** Index of the sample at time t (samples are every dt, the first at dt). */
export const sampleAt = (t: number, dt: number, n: number) =>
  Math.max(0, Math.min(n - 1, Math.round(t / dt) - 1));

/* ───────────── The ramp ───────────── */

export type RampGeometry = {
  /** SVG point where s = s0 sits on the ramp surface */
  ox: number;
  oy: number;
  /** s range shown, metres along the ramp */
  s0: number;
  s1: number;
  /** pixels per metre (same on both axes) */
  k: number;
  /** ramp angle, degrees */
  deg: number;
};

export function rampPoint(g: RampGeometry, s: number, lift = 0) {
  const a = (g.deg * Math.PI) / 180;
  const d = (s - g.s0) * g.k;
  // along the ramp, then `lift` px along the upward normal
  return {
    x: g.ox + d * Math.cos(a) - lift * Math.sin(a),
    y: g.oy - d * Math.sin(a) - lift * Math.cos(a),
  };
}

/** The ramp itself: a hatched wedge of ground with tick marks every 10 cm. */
export function Ramp({
  g,
  hatchId,
  depth = 26,
  ticks = true,
}: {
  g: RampGeometry;
  hatchId: string;
  depth?: number;
  ticks?: boolean;
}) {
  const a = rampPoint(g, g.s0);
  const b = rampPoint(g, g.s1);
  const bottom = Math.max(a.y, b.y) + depth;
  const wedge = `M${a.x} ${a.y} L${b.x} ${b.y} L${b.x} ${bottom} L${a.x} ${bottom} Z`;
  const tk: number[] = [];
  for (let s = Math.ceil(g.s0 * 10) / 10; s <= g.s1 + 1e-9; s += 0.1)
    tk.push(Number(s.toFixed(2)));
  return (
    <g>
      <path d={wedge} fill={C.surface2} />
      <path d={wedge} fill={`url(#${hatchId})`} />
      <line
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke={C.ink2}
        strokeWidth={1.6}
      />
      {ticks &&
        tk.map((s) => {
          const p = rampPoint(g, s);
          const q = rampPoint(g, s, -5);
          return (
            <line
              key={s}
              x1={p.x}
              y1={p.y}
              x2={q.x}
              y2={q.y}
              stroke={C.ink3}
              strokeWidth={1}
            />
          );
        })}
    </g>
  );
}

/** A small cart seen from the side, sitting on the ramp at s. Drawn in ink: it's the real cart. */
export function Cart({
  g,
  s,
  w = 46,
  h = 24,
}: {
  g: RampGeometry;
  s: number;
  w?: number;
  h?: number;
}) {
  const p = rampPoint(g, s);
  const r = 5.5;
  return (
    <g transform={`translate(${p.x} ${p.y}) rotate(${-g.deg})`}>
      <rect
        x={-w / 2}
        y={-h - 2 * r + 1}
        width={w}
        height={h}
        rx={6}
        fill={C.surface}
        stroke={C.ink}
        strokeWidth={2.2}
      />
      <circle cx={-w / 2 + 11} cy={-r} r={r} fill={C.ink} />
      <circle cx={w / 2 - 11} cy={-r} r={r} fill={C.ink} />
      <circle cx={-w / 2 + 11} cy={-r} r={1.8} fill={C.surface} />
      <circle cx={w / 2 - 11} cy={-r} r={1.8} fill={C.surface} />
    </g>
  );
}

/** The target position: a blue post standing on the ramp, with an optional dead band either side. */
export function TargetMark({
  g,
  s,
  band = 0,
  label = "target",
  height = 92,
  size = 12,
}: {
  g: RampGeometry;
  s: number;
  band?: number;
  label?: string;
  height?: number;
  size?: number;
}) {
  const base = rampPoint(g, s);
  const top = rampPoint(g, s, height);
  const bandPoly =
    band > 0
      ? [
          rampPoint(g, s - band),
          rampPoint(g, s + band),
          rampPoint(g, s + band, height - 8),
          rampPoint(g, s - band, height - 8),
        ]
          .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(" ") + " Z"
      : null;
  return (
    <g>
      {bandPoly && (
        <path
          d={bandPoly}
          fill={mix(C.a, 0.14)}
          stroke={mix(C.a, 0.45)}
          strokeWidth={1}
        />
      )}
      <line
        x1={base.x}
        y1={base.y}
        x2={top.x}
        y2={top.y}
        stroke={C.a}
        strokeWidth={2}
        strokeDasharray="4 4"
      />
      <Label x={top.x} y={top.y - 6} color={C.a} weight={600} size={size}>
        {label}
      </Label>
    </g>
  );
}

/**
 * The motor's push, drawn as an orange arrow along the ramp just above the cart.
 * `force` in newtons; positive pushes uphill. Length is `pxPerN` per newton.
 */
export function PushArrow({
  g,
  s,
  force,
  pxPerN = 3,
  lift = 44,
  label,
  size = 12,
}: {
  g: RampGeometry;
  s: number;
  force: number;
  pxPerN?: number;
  lift?: number;
  label?: ReactNode;
  size?: number;
}) {
  const len = force * pxPerN;
  if (Math.abs(len) < 8)
    return label ? (
      <ArrowLabel g={g} s={s} lift={lift} text={label} size={size} />
    ) : null;
  const from = rampPoint(g, s, lift);
  const to = rampPoint(g, s + len / g.k, lift);
  return (
    <g>
      <Arrow from={from} to={to} color={C.signal} width={3} head={9} />
      {label && (
        <ArrowLabel
          g={g}
          s={s + len / g.k / 2}
          lift={lift + 12}
          text={label}
          size={size}
        />
      )}
    </g>
  );
}

function ArrowLabel({
  g,
  s,
  lift,
  text,
  size,
}: {
  g: RampGeometry;
  s: number;
  lift: number;
  text: ReactNode;
  size: number;
}) {
  const p = rampPoint(g, s, lift);
  return (
    <Label x={p.x} y={p.y} color={C.signal} weight={600} size={size}>
      {text}
    </Label>
  );
}

/* ───────────── Plot helpers ───────────── */

/** A small title in the top-left corner of a plot. */
export function PlotTitle({
  x,
  y,
  children,
  color = C.ink2,
  size = 12,
}: {
  x: number;
  y: number;
  children: ReactNode;
  color?: string;
  size?: number;
}) {
  return (
    <Label x={x} y={y} anchor="start" color={color} size={size} weight={600}>
      {children}
    </Label>
  );
}

/** Clip-path definition for a plot area, so traces never spill over the axes. */
export function ClipRect({
  id,
  x0,
  x1,
  y0,
  y1,
}: {
  id: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}) {
  return (
    <defs>
      <clipPath id={id}>
        <rect
          x={Math.min(x0, x1)}
          y={Math.min(y0, y1)}
          width={Math.abs(x1 - x0)}
          height={Math.abs(y1 - y0)}
        />
      </clipPath>
    </defs>
  );
}

export const fmtCm = (m: number, digits = 0) =>
  `${(m * 100).toFixed(digits)} cm`;
