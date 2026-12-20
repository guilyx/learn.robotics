"use client";

/**
 * Viz kit — the shared parts every interactive visual is built from.
 * Keep visuals consistent: wrap in <VizFrame>, use <Slider>/<Segmented>/<VizButton>
 * for controls, <Readout> for live numbers, colours from "@/lib/palette".
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type PointerEvent as ReactPointerEvent,
} from "react";
import clsx from "clsx";
import { C } from "@/lib/palette";

/* ───────────── Frame ───────────── */

export function VizFrame({
  title,
  hint,
  children,
  controls,
  readouts,
  caption,
  className,
}: {
  title?: string;
  /** Short instruction, e.g. "Drag the dots". */
  hint?: string;
  children: ReactNode;
  controls?: ReactNode;
  readouts?: ReactNode;
  caption?: ReactNode;
  className?: string;
}) {
  return (
    <figure className={clsx("not-prose my-8 overflow-hidden rounded-3xl border border-line bg-surface", className)}>
      {(title || hint) && (
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
          {title && <p className="text-sm font-medium text-ink">{title}</p>}
          {hint && (
            <p className="flex items-center gap-1.5 text-xs text-ink-3">
              <span className="size-1.5 rounded-full bg-signal animate-pulse-dot" />
              {hint}
            </p>
          )}
        </div>
      )}
      {readouts && <div className="flex flex-wrap gap-2 px-5 pt-4">{readouts}</div>}
      <div className="relative">{children}</div>
      {controls && (
        <div className="grid gap-x-6 gap-y-3 border-t border-line px-5 py-4 sm:grid-cols-2 [&>*:only-child]:col-span-full">
          {controls}
        </div>
      )}
      {caption && (
        <figcaption className="border-t border-line px-5 py-3 text-sm leading-relaxed text-ink-3">{caption}</figcaption>
      )}
    </figure>
  );
}

/* ───────────── Controls ───────────── */

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  format = (v) => v.toFixed(2),
  color = C.signal,
  className,
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  color?: string;
  className?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className={clsx("block", className)}>
      <span className="flex items-baseline justify-between text-sm">
        <span className="text-ink-2">{label}</span>
        <span className="font-mono text-[13px] text-ink tabular-nums">{format(value)}</span>
      </span>
      <input
        type="range"
        className="slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--fill" as string]: `${pct}%`, ["--track" as string]: color }}
      />
    </label>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <span className="text-sm text-ink-2">{label}</span>}
      <div className="inline-flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-line-strong p-1" role="radiogroup">
        {options.map((o) => (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={clsx(
              "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition",
              o.value === value ? "bg-ink text-bg" : "text-ink-3 hover:text-ink",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function VizButton({
  onClick,
  children,
  variant = "ghost",
  disabled,
  className,
}: {
  onClick: () => void;
  children: ReactNode;
  variant?: "primary" | "ghost";
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition disabled:opacity-40",
        variant === "primary"
          ? "bg-signal text-signal-ink hover:brightness-110"
          : "border border-line-strong text-ink-2 hover:border-ink-3 hover:text-ink",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Readout({
  label,
  value,
  color = C.ink,
  big,
}: {
  label: ReactNode;
  value: ReactNode;
  color?: string;
  big?: boolean;
}) {
  return (
    <div className="flex items-baseline gap-2 rounded-full border border-line bg-surface-2 px-3 py-1.5">
      <span className="text-xs text-ink-3">{label}</span>
      <span className={clsx("font-mono font-semibold tabular-nums", big ? "text-base" : "text-sm")} style={{ color }}>
        {value}
      </span>
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: ReactNode; shape?: "dot" | "line" }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-3">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {it.shape === "line" ? (
            <span className="h-0.5 w-4 rounded" style={{ background: it.color }} />
          ) : (
            <span className="size-2.5 rounded-full" style={{ background: it.color }} />
          )}
          {it.label}
        </span>
      ))}
    </div>
  );
}

/* ───────────── Maths helpers ───────────── */

export interface Scale {
  (v: number): number;
  invert: (px: number) => number;
  domain: [number, number];
  range: [number, number];
}

export function scaleLinear(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const k = (r1 - r0) / (d1 - d0);
  const s = ((v: number) => r0 + (v - d0) * k) as Scale;
  s.invert = (px: number) => d0 + (px - r0) / k;
  s.domain = domain;
  s.range = range;
  return s;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Evenly spaced ticks, like d3.ticks but tiny. */
export function ticks(lo: number, hi: number, count = 5) {
  const span = hi - lo;
  const step0 = Math.pow(10, Math.floor(Math.log10(span / count)));
  const err = span / count / step0;
  const step = step0 * (err >= 7 ? 10 : err >= 3 ? 5 : err >= 1.5 ? 2 : 1);
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

/* ───────────── Pointer / sizing hooks ───────────── */

/** Convert a pointer event into SVG viewBox coordinates. */
export function svgPoint(svg: SVGSVGElement, e: { clientX: number; clientY: number }) {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = pt.matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

/**
 * Drag helper for SVG. Returns handlers to spread on a draggable element.
 * onMove receives viewBox coordinates.
 */
export function useSvgDrag(
  svgRef: RefObject<SVGSVGElement | null>,
  onMove: (p: { x: number; y: number }) => void,
  onEnd?: () => void,
) {
  const [dragging, setDragging] = useState(false);
  const move = useRef(onMove);
  move.current = onMove;
  const end = useRef(onEnd);
  end.current = onEnd;

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      const svg = svgRef.current;
      if (!svg) return;
      e.preventDefault();
      (e.target as Element).setPointerCapture?.(e.pointerId);
      setDragging(true);
      move.current(svgPoint(svg, e));
      const mv = (ev: PointerEvent) => move.current(svgPoint(svg, ev));
      const up = () => {
        setDragging(false);
        end.current?.();
        window.removeEventListener("pointermove", mv);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      };
      window.addEventListener("pointermove", mv);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    },
    [svgRef],
  );

  return { dragging, handlers: { onPointerDown, style: { touchAction: "none" as const, cursor: dragging ? "grabbing" : "grab" } } };
}

/** Width of an element, kept up to date. */
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setW(entry.contentRect.width));
    ro.observe(el);
    setW(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** True while the element is on screen (pause animations otherwise). */
export function useInView<T extends Element>(ref: RefObject<T | null>, margin = "0px") {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return inView;
}

/** requestAnimationFrame loop with delta time in seconds. */
export function useAnimationFrame(cb: (dt: number, t: number) => void, running = true) {
  const fn = useRef(cb);
  fn.current = cb;
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const start = last;
    const loop = (now: number) => {
      // The first rAF timestamp can be a little earlier than performance.now() at mount: clamp at 0.
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      fn.current(dt, (now - start) / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running]);
}

export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

/* ───────────── SVG primitives ───────────── */

/**
 * Font size (in SVG user units) that renders at least `base` px on screen,
 * however much the SVG is scaled down (phones). Attach the ref to any element inside the <svg>.
 */
export function useReadableFontSize<T extends SVGElement>(base = 11, max = 19) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState(base);
  useEffect(() => {
    const svg = ref.current?.ownerSVGElement;
    if (!svg) return;
    const update = () => {
      const m = svg.getScreenCTM();
      if (m && m.a > 0) setSize(Math.min(max, Math.max(base, base / m.a)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(svg);
    return () => ro.disconnect();
  }, [base, max]);
  return [ref, size] as const;
}

/** Light axes + grid for an SVG plot. Tick text stays readable on small screens. */
export function Axes({
  x,
  y,
  xLabel,
  yLabel,
  xTicks,
  yTicks,
  grid = true,
  format = (v: number) => String(v),
  xFormat,
  yFormat,
}: {
  x: Scale;
  y: Scale;
  xLabel?: string;
  yLabel?: string;
  xTicks?: number[];
  yTicks?: number[];
  grid?: boolean;
  format?: (v: number) => string;
  xFormat?: (v: number) => string;
  yFormat?: (v: number) => string;
}) {
  const fx = xFormat ?? format;
  const fy = yFormat ?? format;
  const [ref, fs] = useReadableFontSize<SVGGElement>(11);
  const k = fs / 11;
  const xt = xTicks ?? ticks(x.domain[0], x.domain[1], 5);
  const yt = yTicks ?? ticks(y.domain[0], y.domain[1], 5);
  const [x0, x1] = x.range;
  const [y0, y1] = y.range;
  return (
    <g ref={ref} fontSize={fs} fontFamily="var(--font-geist-mono), monospace" fill={C.ink3}>
      {grid &&
        xt.map((t) => <line key={`gx${t}`} x1={x(t)} x2={x(t)} y1={y0} y2={y1} stroke={C.line} />)}
      {grid &&
        yt.map((t) => <line key={`gy${t}`} y1={y(t)} y2={y(t)} x1={x0} x2={x1} stroke={C.line} />)}
      <line x1={x0} x2={x1} y1={y0} y2={y0} stroke={C.lineStrong} />
      <line x1={x0} x2={x0} y1={y0} y2={y1} stroke={C.lineStrong} />
      {xt.map((t) => (
        <text key={`tx${t}`} x={x(t)} y={y0 + 5 + fs} textAnchor="middle">
          {fx(t)}
        </text>
      ))}
      {yt.map((t) => (
        <text key={`ty${t}`} x={x0 - 8} y={y(t) + fs * 0.36} textAnchor="end">
          {fy(t)}
        </text>
      ))}
      {xLabel && (
        <text x={(x0 + x1) / 2} y={y0 + 10 + 2.2 * fs} textAnchor="middle" fill={C.ink2} fontFamily="var(--font-geist-sans), sans-serif" fontSize={12 * k}>
          {xLabel}
        </text>
      )}
      {yLabel && (
        <text
          transform={`translate(${x0 - 20 - 1.6 * fs} ${(y0 + y1) / 2}) rotate(-90)`}
          textAnchor="middle"
          fill={C.ink2}
          fontFamily="var(--font-geist-sans), sans-serif"
          fontSize={12 * k}
        >
          {yLabel}
        </text>
      )}
    </g>
  );
}

/* Robotics drawing parts: robots, frames, arrows, obstacles. */
export * from "./robotics";
