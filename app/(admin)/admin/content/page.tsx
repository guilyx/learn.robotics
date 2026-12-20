import Link from "next/link";
import clsx from "clsx";
import { requireAdminPage } from "@/lib/auth/session";
import { getContentFunnels, MIN_LEARNERS_FOR_DROP, type Drop, type LessonFunnel } from "@/lib/admin/queries";
import { DAY, fmtInt, fmtPct } from "@/lib/admin/format";
import { Accent, Empty, FilterLinks, PageHeader, Pill } from "@/components/admin/ui";
import { StepBars } from "@/components/admin/charts";

export const metadata = { title: "Content" };

const WINDOWS = [
  { value: "7", label: "7 days", days: 7 },
  { value: "30", label: "30 days", days: 30 },
  { value: "90", label: "90 days", days: 90 },
  { value: "all", label: "All time", days: null },
] as const;

/** The weak step is the one people stop on: they reached it but never reached the next one. */
const stepName = (d: Drop, steps: LessonFunnel["steps"]) => {
  const at = steps[d.from];
  return {
    at: `Step ${d.from + 1}`,
    title: at?.title ?? "",
    next: d.to === "done" ? "didn't complete the lesson" : `didn't reach step ${d.to + 1}`,
  };
};

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ window?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const win = WINDOWS.find((w) => w.value === sp.window) ?? WINDOWS[3];
  const since = win.days ? new Date(Date.now() - win.days * DAY) : undefined;
  const chapters = await getContentFunnels(since);

  const all = chapters.flatMap((c) => c.lessons.map((l) => ({ chapter: c.chapter, lesson: l })));
  const anyData = all.some((x) => x.lesson.started > 0 || x.lesson.completed > 0);
  const weakest = all
    .filter((x) => x.lesson.weak && x.lesson.started >= 2 * MIN_LEARNERS_FOR_DROP)
    .sort((a, b) => b.lesson.weak!.share - a.lesson.weak!.share || b.lesson.weak!.lost - a.lesson.weak!.lost)
    .slice(0, 5);

  return (
    <>
      <PageHeader eyebrow="Content" title={<>Where learners <Accent>stop</Accent>.</>}>
        For each lesson: how many opened it, how many finished, and the step where the most people left. Counts are
        distinct learners, signed in or not.
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <FilterLinks
          label="Time window"
          value={win.value}
          options={WINDOWS.map((w) => ({ value: w.value, label: w.label, href: w.value === "all" ? "/admin/content" : `/admin/content?window=${w.value}` }))}
        />
        <p className="text-xs text-ink-3">
          The weak step is where the biggest share of learners stop: they reach it but not the next one. Steps with fewer than{" "}
          {MIN_LEARNERS_FOR_DROP} learners are ignored.
        </p>
      </div>

      {!anyData && <Empty title="No step views yet">Once learners open lessons, their path through each step shows up here.</Empty>}

      {weakest.length > 0 && (
        <section className="card mb-10 overflow-hidden">
          <header className="flex items-baseline justify-between gap-4 px-5 pt-4">
            <div>
              <h2 className="text-[15px] font-semibold text-ink">Fix these first</h2>
              <p className="mt-0.5 text-xs text-ink-3">The five steps where the biggest share of learners stop.</p>
            </div>
          </header>
          <ol className="mt-2 divide-y divide-line">
            {weakest.map(({ chapter, lesson }) => {
              const d = lesson.weak!;
              const name = stepName(d, lesson.steps);
              return (
                <li key={lesson.id}>
                  <a href={`#${lesson.id.replace("/", "--")}`} className="flex items-center gap-4 px-5 py-3 transition hover:bg-surface-2">
                    <span className="w-14 shrink-0 font-mono text-lg font-semibold text-bad tabular-nums">−{Math.round(d.share * 100)}%</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">
                        <span className="font-mono text-xs text-ink-3">{String(chapter.number).padStart(2, "0")}</span> {lesson.title}
                      </span>
                      <span className="block text-xs text-ink-3 sm:truncate">
                        {name.at}
                        {name.title && ` · ${name.title}`} · {fmtInt(d.lost)} of {fmtInt(lesson.steps[d.from]?.learners ?? 0)} {name.next}
                      </span>
                    </span>
                    <span className="text-ink-3" aria-hidden>
                      ↓
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <div className="space-y-10">
        {chapters.map(({ chapter, lessons }) => {
          const project = lessons[lessons.length - 1];
          const hasData = lessons.some((l) => l.started > 0 || l.completed > 0);
          return (
            <section key={chapter.slug} aria-labelledby={`ch-${chapter.slug}`}>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 id={`ch-${chapter.slug}`} className="flex items-baseline gap-3 text-lg font-semibold tracking-tight text-ink">
                  <span className="font-mono text-xs font-normal text-ink-3">{String(chapter.number).padStart(2, "0")}</span>
                  {chapter.title}
                </h2>
                <p className="text-xs text-ink-3">
                  <span className="font-mono text-ink-2">{fmtInt(lessons[0]?.started ?? 0)}</span> opened the first lesson ·{" "}
                  <span className="font-mono text-ink-2">{fmtInt(project?.completed ?? 0)}</span> finished the project
                </p>
              </div>
              <div className="card overflow-visible">
                <div
                  className={clsx(
                    "hidden grid-cols-[minmax(0,1fr)_5rem_5rem_6.5rem_10rem_minmax(0,14rem)] gap-4 border-b border-line px-5 py-2.5 text-xs font-medium text-ink-3",
                    hasData && "lg:grid",
                  )}
                >
                  <span>Lesson</span>
                  <span className="text-right">Opened</span>
                  <span className="text-right">Finished</span>
                  <span>Rate</span>
                  <span>Learners per step</span>
                  <span>Biggest drop</span>
                </div>
                <ul className="divide-y divide-line">
                  {lessons.map((l) => (
                    <LessonRow key={l.id} chapterSlug={chapter.slug} lesson={l} />
                  ))}
                </ul>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function LessonRow({ chapterSlug, lesson: l }: { chapterSlug: string; lesson: LessonFunnel }) {
  const anchor = l.id.replace("/", "--");
  const name = l.weak ? stepName(l.weak, l.steps) : null;
  const weakAt = l.weak ? l.weak.from : null;
  const rate = l.rate === null ? null : Math.min(1, l.rate);

  const title = l.kind === "project" ? l.title.replace(/^Project:\s*/, "") : l.title;

  // Nothing to chart yet: one quiet line instead of an empty funnel.
  if (l.started === 0 && l.completed === 0) {
    return (
      <li id={anchor} className="flex items-center gap-2 px-5 py-3 text-sm text-ink-3">
        <span className="w-3" aria-hidden />
        <span className="min-w-0 truncate">{title}</span>
        {l.kind === "project" && <Pill tone="quiet">project</Pill>}
        <span className="ml-auto shrink-0 text-xs">
          {l.written ? `${l.steps.length} steps · no learners yet` : "not written yet"}
        </span>
      </li>
    );
  }

  return (
    <li id={anchor} className="scroll-mt-32">
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-5 py-3.5 transition hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_5rem_5rem_6.5rem_10rem_minmax(0,14rem)] [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 items-center gap-2">
            <span className="text-ink-3 transition group-open:rotate-90" aria-hidden>
              ›
            </span>
            <span className="truncate text-sm font-medium text-ink">{title}</span>
            {l.kind === "project" && <Pill tone="signal">project</Pill>}
          </span>

          {/* phone: numbers on one line */}
          <span className="text-right font-mono text-xs text-ink-3 lg:hidden">
            <span className="text-ink-2">{fmtInt(l.completed)}</span>/{fmtInt(l.started)} · {rate === null ? "—" : fmtPct(rate)}
          </span>

          <span className="hidden text-right font-mono text-sm text-ink-2 tabular-nums lg:block">{fmtInt(l.started)}</span>
          <span className="hidden text-right font-mono text-sm text-ink-2 tabular-nums lg:block">{fmtInt(l.completed)}</span>
          <span className="hidden items-center gap-2 lg:flex">
            <span className="w-9 font-mono text-sm text-ink tabular-nums">{rate === null ? "—" : fmtPct(rate)}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3" aria-hidden>
              <span className="block h-full rounded-full bg-signal" style={{ width: `${(rate ?? 0) * 100}%` }} />
            </span>
          </span>

          <span className="col-span-2 flex flex-wrap items-end gap-x-5 gap-y-2 lg:contents">
            <span className="lg:block">
              {l.steps.length > 0 ? (
                <StepBars steps={l.steps} completed={l.completed} weakAt={weakAt} lesson={l.title} />
              ) : (
                <span className="text-xs text-ink-3">No steps</span>
              )}
            </span>
            <span className="min-w-0 text-xs leading-snug">
              {l.weak && name ? (
                <>
                  <span className="font-mono font-semibold text-bad">−{Math.round(l.weak.share * 100)}%</span>{" "}
                  <span className="text-ink-2">stop at {name.at.toLowerCase()}</span>
                  {name.title && <span className="text-ink-3"> · {name.title}</span>}
                </>
              ) : (
                <span className="text-ink-3">{l.started < MIN_LEARNERS_FOR_DROP ? "Too few learners yet" : "No drop"}</span>
              )}
            </span>
          </span>
        </summary>

        <div className="border-t border-line bg-surface-2/40 px-5 py-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="text-xs text-ink-3">
                  <th className="w-10 py-1.5 text-left font-medium">#</th>
                  <th className="py-1.5 text-left font-medium">Step</th>
                  <th className="w-20 py-1.5 text-right font-medium">Learners</th>
                  <th className="w-44 py-1.5 pl-4 text-left font-medium">Of those who opened it</th>
                  <th className="w-28 py-1.5 text-right font-medium">Stopped here</th>
                </tr>
              </thead>
              <tbody>
                {[...l.steps.map((s) => ({ key: String(s.index), num: String(s.index + 1), title: s.title || "Untitled step", n: s.learners })), { key: "done", num: "✓", title: "Completed the lesson", n: l.completed }].map((row, i, rows) => {
                  // Of those who reached this step, the share who never reached the next one.
                  const next = i < rows.length - 1 ? rows[i + 1].n : null;
                  const lost = next !== null && row.n > 0 ? Math.max(0, row.n - next) / row.n : null;
                  const isWeak = weakAt === i;
                  return (
                    <tr key={row.key} className={clsx("border-t border-line", isWeak && "bg-bad/6")}>
                      <td className="py-2 font-mono text-xs text-ink-3">{row.num}</td>
                      <td className="py-2 pr-4 text-ink-2">
                        {row.title}
                        {isWeak && (
                          <span className="ml-2 text-xs font-medium text-bad">
                            <span aria-hidden>▼</span> biggest drop
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-right font-mono text-ink tabular-nums">{fmtInt(row.n)}</td>
                      <td className="py-2 pl-4">
                        <span className="flex items-center gap-2">
                          <span className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                            <span
                              className={clsx("block h-full rounded-full", isWeak ? "bg-data-b" : "bg-data-a")}
                              style={{ width: `${l.started ? Math.min(1, row.n / l.started) * 100 : 0}%` }}
                            />
                          </span>
                          <span className="font-mono text-xs text-ink-3 tabular-nums">{l.started ? fmtPct(row.n / l.started) : "—"}</span>
                        </span>
                      </td>
                      <td className={clsx("py-2 text-right font-mono text-xs tabular-nums", isWeak ? "font-semibold text-bad" : "text-ink-3")}>
                        {lost === null ? "" : lost === 0 ? "0%" : `−${fmtPct(lost)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-3">
            <Link href={`/learn/${chapterSlug}/${l.slug}`} className="font-medium text-ink-2 hover:text-ink">
              Open the lesson →
            </Link>
          </p>
        </div>
      </details>
    </li>
  );
}
