"use client";

import { useState, type ReactNode } from "react";
import clsx from "clsx";
import { useLevel } from "@/lib/progress";
import { LEVEL_ORDER, type Level } from "@/content/curriculum";
import { LevelIcon } from "@/components/brand/LevelIcon";
import { C, LEVEL_COLOR, withAlpha } from "@/lib/palette";

/* ───────────── KeyIdea: the one sentence to remember ───────────── */

export function KeyIdea({ children }: { children: ReactNode }) {
  return (
    <div className="not-prose relative my-8 overflow-hidden rounded-2xl border border-signal/25 bg-signal/[0.06] px-6 py-5">
      <div className="absolute inset-y-0 left-0 w-1 bg-signal" />
      <p className="mb-1.5 text-[11px] font-semibold tracking-[0.18em] text-signal uppercase">Key idea</p>
      <div className="text-xl leading-snug font-medium tracking-tight text-ink text-balance [&_em]:display [&_em]:text-signal [&_p+p]:mt-2">
        {children}
      </div>
    </div>
  );
}

/* ───────────── Callout ───────────── */

const CALLOUT = {
  note: { icon: "i", label: "Note", cls: "border-line-strong bg-surface", accent: "text-ink-2" },
  tip: { icon: "✦", label: "Tip", cls: "border-good/25 bg-good/[0.05]", accent: "text-good" },
  warn: { icon: "!", label: "Watch out", cls: "border-grad/30 bg-grad/[0.06]", accent: "text-grad" },
  try: { icon: "↗", label: "Try this", cls: "border-data-a/30 bg-data-a/[0.06]", accent: "text-data-a" },
} as const;

export function Callout({
  kind = "note",
  title,
  children,
}: {
  kind?: keyof typeof CALLOUT;
  title?: string;
  children: ReactNode;
}) {
  const c = CALLOUT[kind] ?? CALLOUT.note;
  return (
    <aside className={clsx("my-6 rounded-2xl border px-5 py-4 text-[1rem] leading-relaxed", c.cls)}>
      <p className={clsx("mb-1 flex items-center gap-2 text-sm font-semibold", c.accent)}>
        <span className="grid size-5 place-items-center rounded-full border border-current text-[10px]">{c.icon}</span>
        {title ?? c.label}
      </p>
      <div className="[&>*+*]:mt-2">{children}</div>
    </aside>
  );
}

/* ───────────── Level lenses ─────────────
 * Same lesson, three depths. A lens is open by default when it matches the
 * learner's level, otherwise it collapses into a one-line chip they can open.
 */

const LENS_ICON = {
  analogy: <LevelIcon level="explorer" className="size-3.5" />,
  mechanics: <LevelIcon level="builder" className="size-3.5" />,
  deep: <LevelIcon level="researcher" className="size-3.5" />,
};

const LENS: Record<
  "analogy" | "mechanics" | "deep",
  { label: string; color: string; openFor: Level[] }
> = {
  analogy: { label: "Analogy", color: LEVEL_COLOR.explorer, openFor: ["explorer"] },
  mechanics: { label: "Under the hood", color: LEVEL_COLOR.builder, openFor: ["builder", "researcher"] },
  deep: { label: "Deep dive", color: LEVEL_COLOR.researcher, openFor: ["researcher"] },
};

function Lens({ kind, title, children }: { kind: keyof typeof LENS; title?: string; children: ReactNode }) {
  const { level } = useLevel();
  const def = LENS[kind];
  const defaultOpen = def.openFor.includes(level);
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? defaultOpen;

  return (
    <div
      className={clsx(
        "my-6 rounded-2xl border transition-colors",
        open ? "bg-surface" : "border-dashed bg-transparent hover:bg-surface/60",
      )}
      style={{ borderColor: open ? withAlpha(def.color, 0.25) : C.lineStrong }}
    >
      <button
        onClick={() => setOverride(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-3.5 text-left"
      >
        <span
          className="grid size-7 shrink-0 place-items-center rounded-full text-sm"
          style={{ background: withAlpha(def.color, 0.12), color: def.color }}
        >
          {LENS_ICON[kind]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold tracking-[0.14em] uppercase" style={{ color: def.color }}>
            {def.label}
          </span>
          {title && <span className="block truncate text-[15px] font-medium text-ink">{title}</span>}
        </span>
        <svg
          viewBox="0 0 12 12"
          className={clsx("size-3.5 text-ink-3 transition-transform", open && "rotate-180")}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.6}
        >
          <path d="M3 4.5l3 3 3-3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className={clsx("grid transition-all duration-300", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          <div className="px-5 pb-5 text-[1.02rem] [&>*+*]:mt-3">{children}</div>
        </div>
      </div>
    </div>
  );
}

export const Analogy = (p: { title?: string; children: ReactNode }) => <Lens kind="analogy" {...p} />;
export const UnderTheHood = (p: { title?: string; children: ReactNode }) => <Lens kind="mechanics" {...p} />;
export const DeepDive = (p: { title?: string; children: ReactNode }) => <Lens kind="deep" {...p} />;

/** Show content only at or above (or exactly at) a level. Use sparingly — prefer lenses. */
export function ForLevel({ min, only, children }: { min?: Level; only?: Level; children: ReactNode }) {
  const { level } = useLevel();
  if (only && level !== only) return null;
  if (min && LEVEL_ORDER.indexOf(level) < LEVEL_ORDER.indexOf(min)) return null;
  return <>{children}</>;
}

/* ───────────── Reveal: tap to show ───────────── */

export function Reveal({ label = "Show answer", children }: { label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        className="my-4 flex items-center gap-2 rounded-full border border-line-strong px-4 py-2 text-sm font-medium text-ink-2 transition hover:border-ink-3 hover:text-ink"
      >
        <span aria-hidden>👀</span> {label}
      </button>
    );
  return <div className="my-4 animate-fade-up rounded-2xl border border-line bg-surface px-5 py-4 [&>*+*]:mt-2">{children}</div>;
}

/* ───────────── Recap ───────────── */

export function Recap({ children }: { children: ReactNode }) {
  return (
    <div className="my-6 rounded-2xl border border-line bg-surface px-6 py-5">
      <p className="mb-2 text-[11px] font-semibold tracking-[0.18em] text-ink-3 uppercase">Recap</p>
      <div className="text-[1.02rem] [&>*+*]:mt-2">{children}</div>
    </div>
  );
}

/* ───────────── Term: inline definition ───────────── */

export function Term({ children, def }: { children: ReactNode; def: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block">
      <button
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
        className="cursor-help border-b border-dashed border-ink-3 text-ink"
      >
        {children}
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-20 mb-2 w-64 -translate-x-1/2 animate-fade-up rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm leading-snug text-ink-2 shadow-xl"
        >
          {def}
        </span>
      )}
    </span>
  );
}
