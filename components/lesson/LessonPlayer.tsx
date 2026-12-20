"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { LessonContext, type LessonCtx } from "./context";
import { PythonProvider } from "@/components/code/python";
import { LessonComplete } from "./LessonComplete";
import { LevelSwitcher } from "@/components/site/LevelSwitcher";
import { ThemeToggle } from "@/components/site/ThemeToggle";
import { progress } from "@/lib/progress";
import { track } from "@/lib/track";

export interface PlayerProps {
  lessonId: string;
  chapter: { slug: string; number: number; title: string };
  lesson: { slug: string; title: string; kind: "lesson" | "project"; minutes: number; index: number; count: number };
  steps: { title: string }[];
  setup: string;
  next?: { href: string; title: string; chapterTitle: string; newChapter: boolean };
  children: ReactNode;
}

type Gates = Record<number, Record<string, { label: string; passed: boolean }>>;

export function LessonPlayer({ lessonId, chapter, lesson, steps, setup, next, children }: PlayerProps) {
  const total = Math.max(steps.length, 1);
  const [current, setCurrent] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [visited, setVisited] = useState<Set<number>>(() => new Set([0]));
  const [gates, setGates] = useState<Gates>({});
  const [finished, setFinished] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  // Resume from ?s=N (e.g. "continue where you left off").
  useEffect(() => {
    const s = Number(new URLSearchParams(window.location.search).get("s"));
    if (Number.isInteger(s) && s > 0 && s < total) {
      setCurrent(s);
      setVisited(new Set(Array.from({ length: s + 1 }, (_, i) => i)));
    }
  }, [total]);

  useEffect(() => {
    progress.visit(lessonId, current);
    track("step_view", lessonId, current);
    const url = new URL(window.location.href);
    if (current > 0) url.searchParams.set("s", String(current));
    else url.searchParams.delete("s");
    window.history.replaceState(null, "", url);
    scroller.current?.scrollTo({ top: 0 });
  }, [current, lessonId]);

  const pending = useMemo(() => {
    const g = gates[current] ?? {};
    return Object.values(g).filter((x) => !x.passed);
  }, [gates, current]);
  const blocked = pending.length > 0;

  const go = useCallback(
    (step: number) => {
      if (step < 0 || step >= total) return;
      setDirection(step >= current ? 1 : -1);
      setVisited((v) => (v.has(step) ? v : new Set(v).add(step)));
      setCurrent(step);
    },
    [current, total],
  );

  const next_ = useCallback(() => {
    if (blocked) return;
    if (current < total - 1) go(current + 1);
    else {
      progress.complete(lessonId);
      track("lesson_complete", lessonId, current);
      setFinished(true);
    }
  }, [blocked, current, total, go, lessonId]);

  const back = useCallback(() => {
    if (finished) setFinished(false);
    else go(current - 1);
  }, [finished, go, current]);

  const ctx: LessonCtx = useMemo(
    () => ({
      lessonId,
      current,
      total,
      direction,
      visited,
      go,
      next: next_,
      back,
      registerGate: (step, id, label) =>
        setGates((g) => {
          if (g[step]?.[id]) return g;
          return { ...g, [step]: { ...g[step], [id]: { label, passed: false } } };
        }),
      unregisterGate: (step, id) =>
        setGates((g) => {
          const entry = g[step]?.[id];
          if (!entry || entry.passed) return g;
          const copy = { ...g[step] };
          delete copy[id];
          return { ...g, [step]: copy };
        }),
      passGate: (step, id) =>
        setGates((g) => ({
          ...g,
          [step]: { ...g[step], [id]: { label: g[step]?.[id]?.label ?? "", passed: true } },
        })),
    }),
    [lessonId, current, total, direction, visited, go, next_, back],
  );

  // Keyboard: → / Enter to continue, ← to go back (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable=true], .cm-editor, [role=slider]")) return;
      // Enter on a focused button/link already clicks it natively.
      if (e.key === "Enter" && t?.closest("button, a")) return;
      if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        if (!finished) next_();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next_, back, finished]);

  const isLast = current === total - 1;
  const chapterHref = `/learn/${chapter.slug}`;

  return (
    <LessonContext.Provider value={ctx}>
      <PythonProvider namespace={lessonId} setup={setup}>
        <div className="flex h-dvh flex-col bg-bg">
          {/* ── top bar ── */}
          <header className="shrink-0 border-b border-line/70">
            <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-6">
              <Link
                href={chapterHref}
                className="grid size-9 place-items-center rounded-full text-ink-3 transition hover:bg-surface-2 hover:text-ink"
                aria-label="Close lesson"
              >
                <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
                </svg>
              </Link>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-medium tracking-wide text-ink-3 uppercase">
                  Chapter {chapter.number} ·{" "}
                  {lesson.kind === "project" ? "Project" : `Lesson ${lesson.index + 1} of ${lesson.count - 1}`}
                </p>
                <p className="truncate text-sm font-medium text-ink">{lesson.title}</p>
              </div>
              <ThemeToggle className="hidden sm:grid" />
              <LevelSwitcher compact />
            </div>
            {/* progress segments */}
            <div className="mx-auto flex max-w-5xl gap-1 px-4 pb-2.5 sm:px-6" role="list" aria-label="Lesson progress">
              {Array.from({ length: total }, (_, i) => {
                const done = finished || i < current;
                const here = !finished && i === current;
                const canJump = visited.has(i) && !finished;
                return (
                  <button
                    key={i}
                    role="listitem"
                    disabled={!canJump}
                    onClick={() => go(i)}
                    title={steps[i]?.title || `Step ${i + 1}`}
                    aria-label={`Step ${i + 1}${steps[i]?.title ? `: ${steps[i].title}` : ""}`}
                    aria-current={here ? "step" : undefined}
                    className="group h-3 flex-1 py-1 disabled:cursor-default"
                  >
                    <span
                      className={clsx(
                        "block h-1 rounded-full transition-all duration-500",
                        done ? "bg-signal" : here ? "bg-ink/70" : "bg-line-strong",
                        canJump && !here && "group-hover:bg-ink/50",
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </header>

          {/* ── content ── */}
          <div ref={scroller} className="flex-1 overflow-y-auto overscroll-contain">
            <main className="mx-auto w-full max-w-[46rem] px-5 pt-10 pb-24 sm:px-8 sm:pt-14">
              {finished ? (
                <LessonComplete
                  lessonId={lessonId}
                  kind={lesson.kind}
                  title={lesson.title}
                  chapter={chapter}
                  minutes={lesson.minutes}
                  next={next}
                />
              ) : (
                children
              )}
            </main>
          </div>

          {/* ── bottom bar ── */}
          {!finished && (
            <footer className="shrink-0 border-t border-line/70 bg-bg/90 backdrop-blur">
              <div className="mx-auto flex h-[72px] max-w-[46rem] items-center gap-3 px-5 sm:px-8">
                <button
                  onClick={back}
                  disabled={current === 0}
                  className="flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium text-ink-2 transition hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-0"
                >
                  <span aria-hidden>←</span> Back
                </button>
                <p className="ml-auto hidden text-right text-sm text-ink-3 sm:block" aria-live="polite">
                  {blocked ? pending[0]?.label : (
                    <>
                      <span className="kbd">→</span> to continue
                    </>
                  )}
                </p>
                <button
                  onClick={next_}
                  disabled={blocked}
                  className={clsx(
                    "ml-auto flex h-11 items-center gap-2 rounded-full px-6 text-[15px] font-semibold transition sm:ml-0",
                    blocked
                      ? "cursor-not-allowed bg-surface-3 text-ink-3"
                      : "bg-signal text-signal-ink hover:brightness-110 active:scale-[0.98]",
                  )}
                >
                  {isLast ? (lesson.kind === "project" ? "Finish project" : "Finish lesson") : "Continue"}
                  <span aria-hidden>{isLast ? "✓" : "→"}</span>
                </button>
              </div>
              {blocked && (
                <p className="-mt-2 pb-2 text-center text-xs text-ink-3 sm:hidden">{pending[0]?.label}</p>
              )}
            </footer>
          )}
        </div>
      </PythonProvider>
    </LessonContext.Provider>
  );
}
