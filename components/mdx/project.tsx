import type { ReactNode } from "react";

/* Building blocks for chapter projects. */

export function Brief({
  goal,
  skills = [],
  time,
  children,
}: {
  goal: string;
  skills?: string[];
  time?: string;
  children?: ReactNode;
}) {
  return (
    <div className="not-prose relative my-8 overflow-hidden rounded-3xl border border-line-strong bg-surface p-6 sm:p-7">
      <div className="bg-grid absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <div className="relative">
        <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-signal uppercase">
          <span className="size-1.5 rounded-full bg-signal animate-pulse-dot" /> Project brief
        </p>
        <p className="mt-3 text-2xl leading-tight font-semibold tracking-tight text-ink text-balance">{goal}</p>
        {children && <div className="mt-3 text-[1.02rem] leading-relaxed text-ink-2 [&>*+*]:mt-2">{children}</div>}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {time && (
            <span className="rounded-full border border-line-strong px-3 py-1 font-mono text-xs text-ink-2">⏱ {time}</span>
          )}
          {skills.map((s) => (
            <span key={s} className="rounded-full bg-surface-3 px-3 py-1 text-xs text-ink-2">
              {s}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Milestone({ n, title, children }: { n: number | string; title: string; children?: ReactNode }) {
  return (
    <div className="not-prose mt-2 mb-5 flex items-center gap-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-signal/40 bg-signal/10 font-mono text-lg font-semibold text-signal">
        {n}
      </span>
      <div>
        <p className="text-[11px] font-semibold tracking-[0.18em] text-ink-3 uppercase">Milestone {n}</p>
        <p className="text-2xl leading-tight font-semibold tracking-tight text-ink">{title}</p>
        {children && <div className="mt-1 text-ink-2">{children}</div>}
      </div>
    </div>
  );
}

export function Stretch({ children }: { children: ReactNode }) {
  return (
    <div className="my-6 rounded-2xl border border-dashed border-violet/40 bg-violet/[0.04] px-6 py-5">
      <p className="mb-2 text-[11px] font-semibold tracking-[0.18em] text-violet uppercase">Stretch goals · optional</p>
      <div className="text-[1.02rem] [&>*+*]:mt-2">{children}</div>
    </div>
  );
}
