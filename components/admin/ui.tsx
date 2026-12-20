/**
 * Admin building blocks. Server-safe (no hooks), tokens only, so they work in both themes.
 */
import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";
import { LEVELS, type Level } from "@/content/curriculum";

/* ───────────── page + card ───────────── */

export function PageHeader({
  eyebrow,
  title,
  children,
  actions,
}: {
  eyebrow: string;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">{eyebrow}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-balance text-ink sm:text-4xl">{title}</h1>
        {children && <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** The serif italic accent word used once per big heading. */
export const Accent = ({ children }: { children: ReactNode }) => (
  <span className="display text-[1.08em] text-signal italic">{children}</span>
);

export function Card({
  title,
  subtitle,
  right,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={clsx("card min-w-0", className)}>
      {(title || right) && (
        <header className="flex items-start justify-between gap-4 px-5 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      {/* bodyClassName replaces the default padding rather than merging with it */}
      <div className={bodyClassName ?? "px-5 pt-3 pb-5"}>{children}</div>
    </section>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mt-12 mb-4 flex items-baseline justify-between gap-4">
      <h2 className="text-lg font-semibold tracking-tight text-ink">{children}</h2>
      {right}
    </div>
  );
}

/* ───────────── figures ───────────── */

export function Stat({
  label,
  value,
  sub,
  delta,
  meter,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  /** Signed change vs. a named period. Up is good for everything on this dashboard. */
  delta?: { value: number; vs: string; format?: (n: number) => string };
  /** 0–1, drawn as a thin bar under the value. */
  meter?: number;
  className?: string;
}) {
  return (
    <div className={clsx("card flex min-w-0 flex-col px-5 py-4", className)}>
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className="mt-1.5 text-3xl font-semibold tracking-tight text-ink">{value}</p>
      {meter !== undefined && (
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
          <div className="h-full rounded-full bg-signal" style={{ width: `${Math.max(0, Math.min(1, meter)) * 100}%` }} />
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-2 text-xs">
        {delta && <Delta {...delta} />}
        {sub && <span className="text-ink-3">{sub}</span>}
      </div>
    </div>
  );
}

export function Delta({ value, vs, format = (n) => String(Math.abs(n)) }: { value: number; vs: string; format?: (n: number) => string }) {
  if (value === 0) return <span className="text-ink-3">± 0 {vs}</span>;
  const up = value > 0;
  return (
    <span className={clsx("font-medium", up ? "text-good" : "text-bad")}>
      <span aria-hidden>{up ? "▲" : "▼"}</span> {up ? "+" : "−"}
      {format(Math.abs(value))} <span className="font-normal text-ink-3">{vs}</span>
    </span>
  );
}

/** One whole split into parts: a thin rounded bar with 2px surface gaps, plus a legend that carries the numbers. */
export function SegmentBar({ parts, label }: { parts: { key: string; label: string; value: number; color: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div>
      <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
        {total === 0 ? (
          <div className="h-full flex-1 rounded-full bg-surface-3" />
        ) : (
          shown.map((p) => (
            <div
              key={p.key}
              title={`${p.label}: ${p.value} (${Math.round((p.value / total) * 100)}%)`}
              className="h-full first:rounded-l-full last:rounded-r-full"
              style={{ flexGrow: p.value, flexBasis: 0, background: p.color }}
            />
          ))
        )}
      </div>
      <ul className="mt-4 space-y-2">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2.5 text-sm">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} />
            <span className="text-ink-2">{p.label}</span>
            <span className="ml-auto font-mono text-ink tabular-nums">{p.value}</span>
            <span className="w-11 text-right font-mono text-xs text-ink-3 tabular-nums">
              {total ? `${Math.round((p.value / total) * 100)}%` : "—"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ───────────── pills ───────────── */

export function Pill({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "good" | "bad" | "signal" | "quiet";
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
        tone === "neutral" && "border border-line-strong text-ink-2",
        tone === "quiet" && "bg-surface-2 text-ink-3",
        tone === "good" && "bg-good/12 text-good",
        tone === "bad" && "bg-bad/12 text-bad",
        tone === "signal" && "bg-signal/12 text-signal",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EmailStatus({ status }: { status: string }) {
  if (status === "sent")
    return (
      <Pill tone="good">
        <span aria-hidden>✓</span> sent
      </Pill>
    );
  if (status === "failed")
    return (
      <Pill tone="bad">
        <span aria-hidden>✗</span> failed
      </Pill>
    );
  return (
    <Pill tone="quiet">
      <span aria-hidden>•</span> {status}
    </Pill>
  );
}

const LEVEL_BG: Record<Level, string> = { explorer: "bg-explorer", builder: "bg-builder", researcher: "bg-researcher" };

export function LevelTag({ level }: { level: string | null }) {
  const l = level && level in LEVELS ? (level as Level) : null;
  if (!l) return <span className="text-ink-3">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ink-2">
      <span className={clsx("size-2 rounded-full", LEVEL_BG[l])} />
      {LEVELS[l].label}
    </span>
  );
}

export function RoleTag({ role }: { role: string }) {
  return role === "admin" ? <Pill tone="signal">admin</Pill> : <span className="text-ink-3">learner</span>;
}

/* ───────────── empty + pagination ───────────── */

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center">
      <div>
        <p className="font-medium text-ink-2">{title}</p>
        {children && <p className="mt-1 text-sm text-ink-3">{children}</p>}
      </div>
    </div>
  );
}

export function Pagination({ page, pages, href, total, noun }: { page: number; pages: number; href: (p: number) => string; total: number; noun: string }) {
  return (
    <nav className="mt-4 flex items-center justify-between gap-4 text-sm text-ink-3" aria-label="Pages">
      <span>
        <span className="font-mono text-ink-2 tabular-nums">{total.toLocaleString("en")}</span> {noun}
        {pages > 1 && (
          <>
            {" "}
            · page {page} of {pages}
          </>
        )}
      </span>
      {pages > 1 && (
        <span className="flex gap-2">
          <PageLink href={page > 1 ? href(page - 1) : undefined}>← Previous</PageLink>
          <PageLink href={page < pages ? href(page + 1) : undefined}>Next →</PageLink>
        </span>
      )}
    </nav>
  );
}

function PageLink({ href, children }: { href?: string; children: ReactNode }) {
  const cls = "inline-flex h-8 items-center rounded-full border px-3.5 text-[13px] font-medium";
  if (!href) return <span className={clsx(cls, "border-line text-ink-3/60")}>{children}</span>;
  return (
    <Link href={href} className={clsx(cls, "border-line-strong text-ink-2 transition hover:border-ink-3 hover:text-ink")}>
      {children}
    </Link>
  );
}

/** Segmented links for filters (date range, status). One row, above the content they scope. */
export function FilterLinks({ label, options, value }: { label: string; options: { value: string; label: string; href: string }[]; value: string }) {
  return (
    <div className="flex max-w-full min-w-0 items-center gap-2">
      <span className="sr-only">{label}</span>
      <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-line-strong p-1">
        {options.map((o) => (
          <Link
            key={o.value}
            href={o.href}
            aria-current={o.value === value ? "true" : undefined}
            className={clsx(
              "shrink-0 rounded-full px-3 py-1 text-[13px] font-medium whitespace-nowrap transition",
              o.value === value ? "bg-ink text-bg" : "text-ink-3 hover:text-ink",
            )}
          >
            {o.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

/* ───────────── tables ───────────── */

export const th = "px-3 py-2.5 text-left text-xs font-medium text-ink-3 whitespace-nowrap first:pl-5 last:pr-5";
export const td = "px-3 py-3 align-middle first:pl-5 last:pr-5";
