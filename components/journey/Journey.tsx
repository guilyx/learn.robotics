"use client";

import Link from "next/link";
import clsx from "clsx";
import { ACTS, ACT_ORDER, ALL_LESSONS, CHAPTERS, LEVELS, actNumeral, lessonId, type ChapterMeta } from "@/content/curriculum";
import { useHydrated, useLevel, useProgress } from "@/lib/progress";
import { LevelPicker } from "./LevelPicker";

export function chapterStats(ch: ChapterMeta, completed: Record<string, number>) {
  const done = ch.lessons.filter((l) => completed[lessonId(ch.slug, l.slug)]).length;
  return { done, total: ch.lessons.length, complete: done === ch.lessons.length };
}

export function Journey({ available }: { available: string[] }) {
  const ready = new Set(available);
  const p = useProgress();
  const hydrated = useHydrated();
  const { level, chosen } = useLevel();
  const doneCount = ALL_LESSONS.filter((l) => p.completed[l.id]).length;
  // Continue where you left off; if that lesson is done, offer the next unfinished one after it.
  const lastIdx = p.last ? ALL_LESSONS.findIndex((l) => l.id === p.last!.id) : -1;
  const resume =
    lastIdx >= 0
      ? !p.completed[ALL_LESSONS[lastIdx].id]
        ? { lesson: ALL_LESSONS[lastIdx], step: p.last!.step }
        : (() => {
            const n = ALL_LESSONS.slice(lastIdx + 1).find((l) => ready.has(l.id) && !p.completed[l.id]);
            return n ? { lesson: n, step: 0 } : undefined;
          })()
      : undefined;
  const start = CHAPTERS.find((c) => c.slug === LEVELS[level].start)!;

  return (
    <div className="mx-auto max-w-4xl px-5 pt-14 sm:px-8 sm:pt-20">
      {/* header */}
      <div className="animate-fade-up">
        <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">Your journey</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
          From zero to <span className="display text-signal italic">autonomous</span>.
        </h1>
        <p className="mt-4 max-w-xl text-lg text-ink-2">
          Sixteen chapters, each ending in something you build. Go in order, or jump to whatever you&apos;re curious about.
        </p>
      </div>

      <div className={clsx("mt-10 grid gap-4 transition-opacity sm:grid-cols-[1fr_auto]", !hydrated && "opacity-0")}>
        {/* progress */}
        <div className="card flex flex-col justify-center gap-3 px-5 py-4">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-ink-2">
              <span className="font-mono text-ink">{doneCount}</span> of {ALL_LESSONS.length} lessons &amp; projects done
            </span>
            <span className="font-mono text-ink-3">{Math.round((doneCount / ALL_LESSONS.length) * 100)}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-line-strong">
            <div
              className="h-full rounded-full bg-signal transition-all duration-700"
              style={{ width: `${(doneCount / ALL_LESSONS.length) * 100}%` }}
            />
          </div>
        </div>
        {resume && ready.has(resume.lesson.id) ? (
          <Link
            href={`/learn/${resume.lesson.chapter.slug}/${resume.lesson.lesson.slug}${resume.step > 0 ? `?s=${resume.step}` : ""}`}
            className="group flex items-center gap-4 rounded-[1.25rem] bg-signal px-5 py-4 text-signal-ink transition hover:brightness-110"
          >
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold tracking-wide uppercase opacity-60">
                {resume.step > 0 ? "Continue" : "Up next"}
              </span>
              <span className="block max-w-56 truncate font-semibold">{resume.lesson.lesson.title}</span>
            </span>
            <span className="ml-auto text-xl transition group-hover:translate-x-0.5">→</span>
          </Link>
        ) : (
          <Link
            href={`/learn/${start.slug}`}
            className="group flex items-center gap-4 rounded-[1.25rem] bg-signal px-5 py-4 text-signal-ink transition hover:brightness-110"
          >
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold tracking-wide uppercase opacity-60">
                {chosen ? `Suggested for ${LEVELS[level].label}s` : "Start here"}
              </span>
              <span className="block max-w-56 truncate font-semibold">
                Ch. {start.number} · {start.title}
              </span>
            </span>
            <span className="ml-auto text-xl transition group-hover:translate-x-0.5">→</span>
          </Link>
        )}
      </div>

      {hydrated && !chosen && (
        <div className="mt-10 animate-fade-up">
          <p className="mb-4 text-sm text-ink-2">First, where are you starting from? Lessons adapt to your answer.</p>
          <LevelPicker compact />
        </div>
      )}

      {/* acts + chapters */}
      <div className="mt-16 space-y-16">
        {ACT_ORDER.map((act) => (
          <section key={act}>
            <div className="mb-6 flex items-baseline gap-4">
              <span className="font-mono text-xs text-ink-3">ACT {actNumeral(act)}</span>
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-ink">{ACTS[act].title}</h2>
                <p className="text-sm text-ink-3">{ACTS[act].summary}</p>
              </div>
            </div>
            <ol className="relative">
              <span className="absolute top-4 bottom-4 left-[19px] w-px bg-line-strong" aria-hidden />
              {CHAPTERS.filter((c) => c.act === act).map((ch) => (
                <ChapterRow
                  key={ch.slug}
                  chapter={ch}
                  ready={ready}
                  completed={p.completed}
                  recommended={chosen && ch.slug === start.slug}
                />
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}

function ChapterRow({
  chapter: ch,
  ready,
  completed,
  recommended,
}: {
  chapter: ChapterMeta;
  ready: Set<string>;
  completed: Record<string, number>;
  recommended: boolean;
}) {
  const { done, total, complete } = chapterStats(ch, completed);
  const anyReady = ch.lessons.some((l) => ready.has(lessonId(ch.slug, l.slug)));

  return (
    <li className="relative pb-5 pl-14 last:pb-0">
      {/* node */}
      <span
        className={clsx(
          "absolute top-4 left-1.5 grid size-[27px] place-items-center rounded-full border-2 bg-bg font-mono text-[11px] font-semibold",
          complete
            ? "border-signal bg-signal text-signal-ink"
            : done > 0
              ? "border-signal text-signal"
              : "border-line-strong text-ink-3",
        )}
      >
        {complete ? "✓" : ch.number}
      </span>

      <div
        className={clsx(
          "group card relative overflow-hidden p-5 transition sm:p-6",
          anyReady ? "hover:border-line-strong" : "opacity-60",
          recommended && "border-signal/40",
        )}
      >
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/learn/${ch.slug}`}
                className="text-lg font-semibold tracking-tight text-ink after:absolute after:inset-0 sm:text-xl"
              >
                {ch.title}
              </Link>
              {recommended && (
                <span className="rounded-full bg-signal/15 px-2 py-0.5 text-[11px] font-semibold text-signal">
                  Start here
                </span>
              )}
              {!anyReady && (
                <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-medium text-ink-3">
                  Coming soon
                </span>
              )}
            </div>
            <p className="mt-1 text-[15px] text-ink-2">{ch.tagline}</p>
          </div>
          <span className="hidden shrink-0 font-mono text-xs text-ink-3 sm:block">
            {done}/{total}
          </span>
        </div>

        <div className="relative z-10 mt-4 flex flex-wrap gap-1.5">
          {ch.lessons.map((l) => {
            const id = lessonId(ch.slug, l.slug);
            const isDone = !!completed[id];
            const isReady = ready.has(id);
            const pill = (
              <span
                className={clsx(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition",
                  l.kind === "project"
                    ? "border-signal/30 text-signal"
                    : isDone
                      ? "border-transparent bg-surface-3 text-ink-2"
                      : "border-line-strong text-ink-3",
                  isReady && "hover:border-ink-3 hover:text-ink",
                )}
              >
                {isDone ? <span className="text-signal">✓</span> : l.kind === "project" ? <span>★</span> : null}
                {l.kind === "project" ? "Project" : l.title}
              </span>
            );
            return isReady ? (
              <Link key={l.slug} href={`/learn/${ch.slug}/${l.slug}`}>
                {pill}
              </Link>
            ) : (
              <span key={l.slug}>{pill}</span>
            );
          })}
        </div>
      </div>
    </li>
  );
}
