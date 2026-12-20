"use client";

import Link from "next/link";
import { LogoMark } from "@/components/brand/Logo";
import { useProgress } from "@/lib/progress";
import { CHAPTERS, lessonId as idOf } from "@/content/curriculum";

export function LessonComplete({
  kind,
  title,
  chapter,
  minutes,
  next,
}: {
  lessonId: string;
  kind: "lesson" | "project";
  title: string;
  chapter: { slug: string; number: number; title: string };
  minutes: number;
  next?: { href: string; title: string; chapterTitle: string; newChapter: boolean };
}) {
  const p = useProgress();
  const ch = CHAPTERS.find((c) => c.slug === chapter.slug);
  const doneInChapter = ch ? ch.lessons.filter((l) => p.completed[idOf(ch.slug, l.slug)]).length : 0;
  const totalInChapter = ch?.lessons.length ?? 0;
  const chapterDone = kind === "project";

  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center text-center animate-fade-up">
      <div className="relative mb-8">
        <div className="absolute inset-0 -z-10 rounded-full bg-signal/20 blur-3xl" />
        <LogoMark animated className="size-28 text-ink" />
      </div>
      <p className="text-xs font-medium tracking-[0.2em] text-signal uppercase">
        {chapterDone ? `Chapter ${chapter.number} complete` : "Lesson complete"}
      </p>
      <h1 className="mt-3 max-w-lg text-3xl font-semibold tracking-tight text-balance text-ink sm:text-4xl">
        {chapterDone ? (
          <>
            You built it. <span className="display text-signal italic">Nice work.</span>
          </>
        ) : (
          title
        )}
      </h1>
      <p className="mt-3 text-ink-3">
        {chapterDone
          ? `You finished “${chapter.title}”, project and all.`
          : `${minutes} min · ${doneInChapter} of ${totalInChapter} done in this chapter`}
      </p>

      <div className="mt-6 flex gap-1.5" aria-hidden>
        {ch?.lessons.map((l) => (
          <span
            key={l.slug}
            className={
              "h-1.5 w-8 rounded-full " + (p.completed[idOf(ch.slug, l.slug)] ? "bg-signal" : "bg-line-strong")
            }
          />
        ))}
      </div>

      <div className="mt-10 flex w-full max-w-sm flex-col gap-3">
        {next && (
          <Link
            href={next.href}
            className="group flex h-14 items-center justify-between rounded-full bg-signal px-6 font-semibold text-signal-ink transition hover:brightness-110"
          >
            <span className="truncate text-left">
              <span className="block text-[11px] font-medium tracking-wide uppercase opacity-60">
                {next.newChapter ? `Next chapter · ${next.chapterTitle}` : "Up next"}
              </span>
              <span className="-mt-0.5 block truncate">{next.title}</span>
            </span>
            <span aria-hidden className="transition group-hover:translate-x-0.5">
              →
            </span>
          </Link>
        )}
        <Link
          href="/learn"
          className="flex h-12 items-center justify-center rounded-full border border-line-strong text-sm font-medium text-ink-2 transition hover:border-ink-3 hover:text-ink"
        >
          Back to your journey
        </Link>
      </div>
    </div>
  );
}
