import clsx from "clsx";
import { CHAPTERS, lessonId } from "@/content/curriculum";
import { fmtDate } from "@/lib/admin/format";
import { lessonStepTitles } from "@/lib/admin/steps";

/**
 * One row per chapter, one cell per lesson: filled = completed, ringed = started, empty = not yet.
 * Projects are diamonds. Each cell names itself (title + state) for hover and screen readers.
 */
export function ProgressGrid({ completed, reached }: { completed: Map<string, Date>; reached: Map<string, number> }) {
  return (
    <div>
      <ol className="space-y-2.5">
        {CHAPTERS.map((ch) => {
          const done = ch.lessons.filter((l) => completed.has(lessonId(ch.slug, l.slug))).length;
          return (
            <li key={ch.slug} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[1.5rem_minmax(0,13rem)_minmax(0,1fr)_auto]">
              <span className="font-mono text-xs text-ink-3">{String(ch.number).padStart(2, "0")}</span>
              <span className="truncate text-sm text-ink-2 max-sm:hidden">{ch.title}</span>
              <span className="flex items-center gap-1.5">
                {ch.lessons.map((l) => {
                  const id = lessonId(ch.slug, l.slug);
                  const at = completed.get(id);
                  const step = reached.get(id);
                  const steps = step !== undefined && !at ? lessonStepTitles(ch.slug, l.slug)?.length : undefined;
                  const state = at ? "done" : step !== undefined ? "started" : "none";
                  const label = `${l.title}: ${
                    at ? `completed ${fmtDate(at)}` : step !== undefined ? `reached step ${step + 1}${steps ? ` of ${steps}` : ""}` : "not started"
                  }`;
                  return (
                    <span
                      key={l.slug}
                      title={label}
                      aria-label={label}
                      role="img"
                      className={clsx(
                        "shrink-0",
                        l.kind === "project" ? "mx-0.5 size-3.5 rotate-45 rounded-[3px]" : "size-[18px] rounded-[5px]",
                        state === "done" && "bg-signal",
                        state === "started" && "border-2 border-signal bg-signal/15",
                        state === "none" && "bg-ink/10",
                      )}
                    />
                  );
                })}
              </span>
              <span className="text-right font-mono text-xs text-ink-3 tabular-nums">
                <span className={done === ch.lessons.length ? "text-ink" : ""}>{done}</span>/{ch.lessons.length}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-3">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-[4px] bg-signal" /> Completed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-[4px] border-2 border-signal bg-signal/15" /> Started
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-[4px] bg-ink/10" /> Not started
        </span>
        <span className="flex items-center gap-1.5">
          <span className="mx-0.5 size-2.5 rotate-45 rounded-[2px] bg-ink-3" /> Project
        </span>
      </div>
    </div>
  );
}
