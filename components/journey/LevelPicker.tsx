"use client";

import { useRouter } from "next/navigation";
import clsx from "clsx";
import { CHAPTERS, LEVELS, LEVEL_ORDER, type Level } from "@/content/curriculum";
import { progress, useHydrated, useProgress } from "@/lib/progress";
import { LevelIcon } from "@/components/brand/LevelIcon";
import { withAlpha } from "@/lib/palette";


export function LevelPicker({ compact = false, navigate = false }: { compact?: boolean; navigate?: boolean }) {
  const p = useProgress();
  const hydrated = useHydrated();
  const router = useRouter();

  const pick = (l: Level) => {
    progress.setLevel(l);
    if (navigate) router.push(`/learn/${LEVELS[l].start}`);
  };

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {LEVEL_ORDER.map((l, i) => {
        const info = LEVELS[l];
        const start = CHAPTERS.find((c) => c.slug === info.start)!;
        const selected = hydrated && p.level === l;
        return (
          <button
            key={l}
            onClick={() => pick(l)}
            style={{ animationDelay: `${i * 70}ms`, ["--c" as string]: info.color }}
            className={clsx(
              "group relative flex animate-fade-up flex-col overflow-hidden rounded-3xl border bg-surface p-6 text-left transition duration-300",
              selected ? "border-[var(--c)]" : "border-line hover:-translate-y-0.5 hover:border-line-strong",
            )}
          >
            <span
              className="pointer-events-none absolute -top-16 -right-16 size-40 rounded-full opacity-0 blur-3xl transition duration-500 group-hover:opacity-25"
              style={{ background: info.color }}
            />
            <span className="flex items-center justify-between">
              <span
                className="grid size-10 place-items-center rounded-2xl text-lg"
                style={{ background: withAlpha(info.color, 0.1), color: info.color }}
              >
                <LevelIcon level={l} className="size-5" />
              </span>
              {selected && (
                <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: withAlpha(info.color, 0.15), color: info.color }}>
                  Selected
                </span>
              )}
            </span>
            <span className="mt-5 text-xs font-medium tracking-wide text-ink-3 uppercase">{info.tagline}</span>
            <span className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">{info.label}</span>
            {!compact && <span className="mt-2 text-[15px] leading-snug text-ink-2">{info.blurb}</span>}
            <span className="mt-3 text-[13px] leading-snug text-ink-3">{info.lens}</span>
            <span className="mt-5 flex items-center gap-1.5 border-t border-line pt-4 text-[13px] text-ink-2">
              Suggested start: <span className="text-ink">Ch. {start.number}</span>
              <span className="ml-auto transition group-hover:translate-x-0.5" style={{ color: info.color }}>
                →
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
