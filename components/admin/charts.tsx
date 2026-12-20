"use client";

/**
 * Admin charts. Thin marks, recessive axes, one colour per series, a hover/focus tooltip on
 * every mark, and the numbers always reachable without hovering (table view or labels).
 * Colours are palette tokens (CSS variables), so the same markup is right in both themes.
 */

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import clsx from "clsx";
import { C, mix } from "@/lib/palette";
import { useWidth } from "@/components/viz/kit";
import { shortDay } from "@/lib/admin/format";

/** Column with a 4px rounded data end and a square base. */
function colPath(x: number, y: number, w: number, h: number, r = 4) {
  if (h <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/** Integer-friendly ticks from 0 that always reach past the max. */
function countTicks(max: number, count = 3) {
  const raw = Math.max(1, max) / count;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const e = raw / p;
  const step = Math.max(1, p * (e > 5 ? 10 : e > 2 ? 5 : e > 1 ? 2 : 1));
  const top = Math.max(step, Math.ceil(Math.max(1, max) / step) * step);
  const out: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) out.push(v);
  return out;
}

const fmt = (n: number) => n.toLocaleString("en");

/* ───────────── daily columns ───────────── */

export function DailyColumns({
  data,
  color,
  unit,
  unitOne,
  label,
  height = 184,
}: {
  data: { key: string; value: number }[];
  color: string;
  /** plural noun, e.g. "sign-ups" */
  unit: string;
  unitOne: string;
  /** accessible name, e.g. "Sign-ups per day, last 30 days" */
  label: string;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const n = data.length;
  const M = { l: 34, r: 4, t: 12, b: 24 };
  const iw = Math.max(0, width - M.l - M.r);
  const ih = height - M.t - M.b;
  const max = Math.max(0, ...data.map((d) => d.value));
  const yt = countTicks(max);
  const top = yt[yt.length - 1];
  const y = (v: number) => M.t + ih - (v / top) * ih;
  const slot = n ? iw / n : 0;
  const bw = Math.max(1, Math.min(24, slot - 2));
  const total = data.reduce((s, d) => s + d.value, 0);
  const peak = data.reduce((b, d, i) => (d.value > data[b].value ? i : b), 0);

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left - M.l) / slot);
    setActive(i >= 0 && i < n ? i : null);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      setActive((a) => Math.max(0, Math.min(n - 1, (a ?? n - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
    }
    if (e.key === "Home") setActive(0);
    if (e.key === "End") setActive(n - 1);
  };

  const a = active !== null ? data[active] : null;
  const ax = active !== null ? M.l + active * slot + slot / 2 : 0;
  const xLabels = n ? [0, Math.floor((n - 1) / 2), n - 1] : [];

  return (
    <div>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            className="block touch-pan-y rounded-md"
            role="img"
            aria-label={`${label}. ${fmt(total)} in total, peak ${fmt(data[peak]?.value ?? 0)} on ${data[peak] ? shortDay(data[peak].key) : "—"}. Use the arrow keys to read each day.`}
            tabIndex={0}
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive((v) => v ?? n - 1)}
            onBlur={() => setActive(null)}
            onKeyDown={onKey}
          >
            {/* grid + y ticks */}
            {yt.map((t) => (
              <g key={t}>
                <line x1={M.l} x2={width - M.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? C.lineStrong : C.line} strokeWidth={1} shapeRendering="crispEdges" />
                <text x={M.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={10.5} fill={C.ink3} className="font-mono tabular-nums">
                  {fmt(t)}
                </text>
              </g>
            ))}
            {/* hovered slot */}
            {active !== null && (
              <rect x={M.l + active * slot} y={M.t} width={slot} height={ih} rx={3} fill={mix(C.ink, 0.06)} />
            )}
            {/* columns */}
            {data.map((d, i) => {
              const h = ih - (y(d.value) - M.t);
              return <path key={d.key} d={colPath(M.l + i * slot + (slot - bw) / 2, y(d.value), bw, h)} fill={color} />;
            })}
            {/* x labels */}
            {xLabels.map((i, k) => (
              <text
                key={i}
                x={M.l + i * slot + slot / 2}
                y={height - 6}
                textAnchor={k === 0 ? "start" : k === xLabels.length - 1 ? "end" : "middle"}
                dx={k === 0 ? -slot / 2 + (slot - bw) / 2 : k === xLabels.length - 1 ? slot / 2 - (slot - bw) / 2 : 0}
                fontSize={10.5}
                fill={C.ink3}
              >
                {shortDay(data[i].key)}
              </text>
            ))}
          </svg>
        )}
        {a && (
          <div
            className="pointer-events-none absolute z-10 rounded-xl border border-line bg-surface px-3 py-2 text-xs whitespace-nowrap shadow-[0_6px_24px_-8px_color-mix(in_oklab,var(--color-ink)_25%,transparent)]"
            style={{
              left: Math.max(70, Math.min(width - 70, ax)),
              top: Math.max(0, y(a.value) - 10),
              transform: "translate(-50%, -100%)",
            }}
          >
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-3 rounded" style={{ background: color }} />
              <span className="font-mono text-sm font-semibold text-ink tabular-nums">{fmt(a.value)}</span>
              <span className="text-ink-3">{a.value === 1 ? unitOne : unit}</span>
            </span>
            <span className="mt-0.5 block text-ink-3">{shortDay(a.key)}</span>
          </div>
        )}
      </div>
      <details className="group mt-2">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs text-ink-3 select-none hover:text-ink-2">
          <span className="transition group-open:rotate-90" aria-hidden>
            ›
          </span>
          Table
        </summary>
        <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-line">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-surface-2">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium text-ink-3">Day (UTC)</th>
                <th className="px-3 py-1.5 text-right font-medium text-ink-3 capitalize">{unit}</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.key} className="border-t border-line">
                  <td className="px-3 py-1 text-ink-2">{shortDay(d.key)}</td>
                  <td className="px-3 py-1 text-right font-mono text-ink tabular-nums">{fmt(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/* ───────────── step drop-off (mini) ───────────── */

export interface MiniStep {
  index: number;
  title: string;
  learners: number;
}

export function StepBars({
  steps,
  completed,
  weakAt,
  lesson,
}: {
  steps: MiniStep[];
  completed: number;
  /** the step most learners stop on (biggest share who never reach the next one), or null */
  weakAt: number | null;
  lesson: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const stages = [...steps.map((s) => ({ name: `Step ${s.index + 1}`, title: s.title, n: s.learners })), { name: "Completed", title: "", n: completed }];
  const BW = 11;
  const GAP = 3;
  const H = 34;
  const LAB = 13;
  const width = stages.length * (BW + GAP) - GAP;
  const max = Math.max(1, ...stages.map((s) => s.n));
  const start = stages[0]?.n ?? 0;

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      setActive((a) => Math.max(0, Math.min(stages.length - 1, (a ?? 0) + (e.key === "ArrowLeft" ? -1 : 1))));
    }
  };

  const a = active !== null ? stages[active] : null;
  const next = active !== null && active < stages.length - 1 ? stages[active + 1] : null;
  const stopPct = a && next && a.n > 0 ? Math.round((Math.max(0, a.n - next.n) / a.n) * 100) : null;

  return (
    <div className="relative inline-block">
      <svg
        width={width}
        height={H + LAB}
        className="block overflow-visible rounded-sm"
        role="img"
        aria-label={`${lesson}: learners per step, ${stages.map((s) => `${s.name} ${s.n}`).join(", ")}`}
        tabIndex={0}
        onPointerLeave={() => setActive(null)}
        // It often sits inside a <summary>: reading the chart shouldn't toggle the row.
        onClick={(e) => e.preventDefault()}
        onFocus={() => setActive((v) => v ?? 0)}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
      >
        {stages.map((s, i) => {
          const h = s.n > 0 ? Math.max(2, (s.n / max) * H) : 0;
          const x = i * (BW + GAP);
          const isDone = i === stages.length - 1;
          return (
            <g key={i} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
              <rect x={x - GAP / 2} y={0} width={BW + GAP} height={H + LAB} fill="transparent" />
              {s.n === 0 && <line x1={x} x2={x + BW} y1={H - 0.5} y2={H - 0.5} stroke={C.lineStrong} />}
              <path
                d={colPath(x, H - h, BW, h, 3)}
                fill={i === weakAt ? C.b : C.a}
                opacity={active === null || active === i ? 1 : 0.55}
              />
              <text x={x + BW / 2} y={H + LAB - 2} textAnchor="middle" fontSize={9} fill={i === weakAt ? C.ink : C.ink3} className="font-mono">
                {isDone ? "✓" : i + 1}
              </text>
            </g>
          );
        })}
      </svg>
      {a && active !== null && (
        <div
          className={clsx(
            "pointer-events-none absolute bottom-full z-20 mb-2 w-max max-w-64 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-[0_6px_24px_-8px_color-mix(in_oklab,var(--color-ink)_25%,transparent)]",
          )}
          style={{ left: active * (BW + GAP) + BW / 2, transform: "translateX(-50%)" }}
        >
          <span className="flex items-baseline gap-1.5">
            <span className="font-mono text-sm font-semibold text-ink tabular-nums">{fmt(a.n)}</span>
            <span className="text-ink-3">
              {a.n === 1 ? "learner" : "learners"}
              {start > 0 && active > 0 && ` · ${Math.round((a.n / start) * 100)}% of starters`}
            </span>
          </span>
          <span className="mt-0.5 block text-ink-2">
            {a.name}
            {a.title && <span className="text-ink-3"> · {a.title}</span>}
          </span>
          {stopPct !== null && (
            <span className={clsx("mt-0.5 block", active === weakAt ? "text-bad" : "text-ink-3")}>
              {stopPct}% stopped here
              {active === weakAt && " · biggest drop"}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
