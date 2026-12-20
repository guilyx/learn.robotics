"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { LEVELS, LEVEL_ORDER } from "@/content/curriculum";
import { progress, useHydrated, useLevel } from "@/lib/progress";

/** Small pill showing the learner's level; click to change it. */
export function LevelSwitcher({ compact = false }: { compact?: boolean }) {
  const { level, chosen } = useLevel();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const info = LEVELS[level];

  return (
    <div ref={root} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={clsx(
          "flex h-9 items-center gap-2 rounded-full border border-line-strong px-3 text-sm text-ink-2 transition hover:border-ink-3 hover:text-ink",
          !hydrated && "opacity-0",
        )}
        title="Change your level"
      >
        <span className="size-2 rounded-full" style={{ background: info.color }} />
        <span className={clsx(compact && "hidden sm:inline")}>{chosen ? info.label : "Pick level"}</span>
        <svg viewBox="0 0 12 12" className="size-3 opacity-60" fill="none" stroke="currentColor" strokeWidth={1.6}>
          <path d="M3 4.5l3 3 3-3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-72 origin-top-right animate-fade-up rounded-2xl border border-line-strong bg-surface-2 p-1.5 shadow-xl shadow-ink/10"
        >
          <p className="px-3 pt-2 pb-1.5 text-xs text-ink-3">Lessons adapt to your level. Change it any time.</p>
          {LEVEL_ORDER.map((l) => (
            <button
              key={l}
              role="menuitemradio"
              aria-checked={l === level}
              onClick={() => {
                progress.setLevel(l);
                setOpen(false);
              }}
              className={clsx(
                "flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-surface-3",
                l === level && "bg-surface-3",
              )}
            >
              <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: LEVELS[l].color }} />
              <span>
                <span className="block text-sm font-medium text-ink">
                  {LEVELS[l].label} <span className="font-normal text-ink-3">· {LEVELS[l].tagline}</span>
                </span>
                <span className="block text-xs leading-snug text-ink-3">{LEVELS[l].lens}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
