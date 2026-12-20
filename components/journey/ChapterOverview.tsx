"use client";

import Link from "next/link";
import clsx from "clsx";
import { ACTS, CHAPTERS, LEVELS, lessonId, type ChapterMeta } from "@/content/curriculum";
import { useHydrated, useLevel, useProgress } from "@/lib/progress";
import { chapterStats } from "./Journey";

export function ChapterOverview({ chapter: ch, available }: { chapter: ChapterMeta; available: string[] }) {
  const ready = new Set(available);
  const p = useProgress();
  const hydrated = useHydrated();
  const { level } = useLevel();
  const { done, total } = chapterStats(ch, p.completed);
  const firstOpen = ch.lessons.find((l) => !p.completed[lessonId(ch.slug, l.slug)] && ready.has(lessonId(ch.slug, l.slug)));
  const first = firstOpen ?? ch.lessons.find((l) => ready.has(lessonId(ch.slug, l.slug)));
  const prev = CHAPTERS.find((c) => c.number === ch.number - 1);
  const next = CHAPTERS.find((c) => c.number === ch.number + 1);
  const startIdx = CHAPTERS.findIndex((c) => c.slug === LEVELS[level].start);
  const skippable = level !== "explorer" && ch.number - 1 < startIdx;

  return (
    <div className="mx-auto max-w-3xl px-5 pt-12 sm:px-8 sm:pt-16">
      <Link href="/learn" className="text-sm text-ink-3 transition hover:text-ink">
        ← Journey
      </Link>

      <div className="mt-8 animate-fade-up">
        <p className="font-mono text-xs tracking-wider text-ink-3 uppercase">
          Act {["I", "II", "III"][ch.act - 1]} · {ACTS[ch.act].title} · Chapter {ch.number}
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-balance text-ink sm:text-6xl">{ch.title}</h1>
        <p className="display mt-3 text-2xl text-signal italic sm:text-3xl">{ch.tagline}</p>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-2">{ch.summary}</p>

        <div className="mt-6 flex flex-wrap gap-2">
          {ch.concepts.map((c) => (
            <span key={c} className="rounded-full border border-line-strong px-3 py-1 text-sm text-ink-2">
              {c}
            </span>
          ))}
        </div>

        {hydrated && skippable && (
          <div className="mt-6 rounded-2xl border border-line bg-surface px-5 py-4 text-[15px] text-ink-2">
            <span className="font-medium" style={{ color: LEVELS[level].color }}>
              {LEVELS[level].label} tip:
            </span>{" "}
            skip this chapter if {ch.skipIf} Or skim it, the visuals are quick.
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-4">
          {first ? (
            <Link
              href={`/learn/${ch.slug}/${first.slug}`}
              className="flex h-12 items-center gap-2 rounded-full bg-signal px-6 font-semibold text-signal-ink transition hover:brightness-110"
            >
              {done === 0 ? "Start chapter" : done === total ? "Review chapter" : "Continue"} <span aria-hidden>→</span>
            </Link>
          ) : (
            <span className="flex h-12 items-center rounded-full bg-surface-3 px-6 font-medium text-ink-3">Coming soon</span>
          )}
          <span className={clsx("font-mono text-sm text-ink-3 transition-opacity", !hydrated && "opacity-0")}>
            {done}/{total} done · ~{ch.lessons.reduce((s, l) => s + l.minutes, 0)} min
          </span>
        </div>
      </div>

      <ol className="mt-14 space-y-2.5">
        {ch.lessons.map((l, i) => {
          const id = lessonId(ch.slug, l.slug);
          const isDone = hydrated && !!p.completed[id];
          const isReady = ready.has(id);
          const project = l.kind === "project";
          const body = (
            <div
              className={clsx(
                "group flex items-center gap-4 rounded-2xl border p-4 transition sm:p-5",
                project ? "border-signal/30 bg-signal/[0.04]" : "border-line bg-surface",
                isReady ? "hover:border-line-strong" : "opacity-50",
              )}
            >
              <span
                className={clsx(
                  "grid size-10 shrink-0 place-items-center rounded-xl font-mono text-sm font-semibold",
                  isDone ? "bg-signal text-signal-ink" : project ? "bg-signal/15 text-signal" : "bg-surface-3 text-ink-3",
                )}
              >
                {isDone ? "✓" : project ? "★" : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">{l.title}</p>
                <p className="text-sm text-ink-3">{l.summary}</p>
              </div>
              <span className="hidden shrink-0 font-mono text-xs text-ink-3 sm:block">{isReady ? `${l.minutes} min` : "soon"}</span>
              {isReady && <span className="text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-ink">→</span>}
            </div>
          );
          return (
            <li key={l.slug}>{isReady ? <Link href={`/learn/${ch.slug}/${l.slug}`}>{body}</Link> : body}</li>
          );
        })}
      </ol>

      <nav className="mt-16 grid grid-cols-2 gap-3 border-t border-line pt-8 text-sm">
        {prev ? (
          <Link href={`/learn/${prev.slug}`} className="rounded-2xl p-3 text-ink-3 transition hover:bg-surface hover:text-ink">
            ← Ch. {prev.number}
            <span className="block truncate font-medium text-ink-2">{prev.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link href={`/learn/${next.slug}`} className="rounded-2xl p-3 text-right text-ink-3 transition hover:bg-surface hover:text-ink">
            Ch. {next.number} →<span className="block truncate font-medium text-ink-2">{next.title}</span>
          </Link>
        )}
      </nav>
    </div>
  );
}
