"use client";

import clsx from "clsx";
import { setThemePref, useThemePref, type ThemePref } from "@/lib/theme";
import { useHydrated } from "@/lib/progress";

const NEXT: Record<ThemePref, ThemePref> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<ThemePref, string> = {
  system: "Theme: match your device",
  light: "Theme: light (Whiteprint)",
  dark: "Theme: dark (Blueprint)",
};

/** Cycles system → light → dark. */
export function ThemeToggle({ className }: { className?: string }) {
  const pref = useThemePref();
  const hydrated = useHydrated();
  return (
    <button
      onClick={() => setThemePref(NEXT[pref])}
      title={`${LABEL[pref]} (click to change)`}
      aria-label={LABEL[pref]}
      className={clsx(
        "grid size-9 place-items-center rounded-full border border-line-strong text-ink-2 transition hover:border-ink-3 hover:text-ink",
        !hydrated && "opacity-0",
        className,
      )}
    >
      {pref === "light" ? (
        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
          <circle cx="10" cy="10" r="3.6" />
          <path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3L6 14M14 6l1.3-1.3" />
        </svg>
      ) : pref === "dark" ? (
        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round">
          <path d="M15.5 12.2A6.2 6.2 0 0 1 7.8 4.5a6.2 6.2 0 1 0 7.7 7.7z" />
        </svg>
      ) : (
        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6}>
          <circle cx="10" cy="10" r="6.2" />
          <path d="M10 3.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor" stroke="none" />
        </svg>
      )}
    </button>
  );
}
