/**
 * Email platform building blocks: status pills, the delivery funnel, reason lists.
 * Server-safe (no hooks), tokens only.
 */
import clsx from "clsx";
import type { ReactNode } from "react";
import { fmtInt, fmtPct } from "@/lib/admin/format";
import { Pill } from "./ui";

export function CampaignStatusPill({ status }: { status: string }) {
  switch (status) {
    case "draft":
      return (
        <Pill tone="quiet">
          <span aria-hidden>✎</span> draft
        </Pill>
      );
    case "scheduled":
      return (
        <Pill tone="neutral">
          <span aria-hidden>◷</span> scheduled
        </Pill>
      );
    case "sending":
      return (
        <Pill tone="signal">
          <span className="size-1.5 animate-pulse-dot rounded-full bg-signal" aria-hidden /> sending
        </Pill>
      );
    case "sent":
      return (
        <Pill tone="good">
          <span aria-hidden>✓</span> sent
        </Pill>
      );
    case "cancelled":
      return (
        <Pill tone="quiet">
          <span aria-hidden>✗</span> cancelled
        </Pill>
      );
    default:
      return <Pill tone="quiet">{status}</Pill>;
  }
}

export function QueueStatusPill({ status, retrying }: { status: string; retrying?: boolean }) {
  switch (status) {
    case "queued":
      return (
        <Pill tone={retrying ? "bad" : "neutral"}>
          <span aria-hidden>{retrying ? "↻" : "◷"}</span> {retrying ? "retrying" : "queued"}
        </Pill>
      );
    case "sending":
      return (
        <Pill tone="signal">
          <span className="size-1.5 animate-pulse-dot rounded-full bg-signal" aria-hidden /> sending
        </Pill>
      );
    case "sent":
      return (
        <Pill tone="good">
          <span aria-hidden>✓</span> sent
        </Pill>
      );
    case "failed":
      return (
        <Pill tone="bad">
          <span aria-hidden>✗</span> failed
        </Pill>
      );
    case "skipped":
      return (
        <Pill tone="quiet">
          <span aria-hidden>–</span> skipped
        </Pill>
      );
    case "cancelled":
      return (
        <Pill tone="quiet">
          <span aria-hidden>⨯</span> cancelled
        </Pill>
      );
    default:
      return <Pill tone="quiet">{status}</Pill>;
  }
}

/**
 * Sent → delivered → opened → clicked as horizontal bars, each against the first stage,
 * with the step-to-step rate written out (so nothing depends on reading bar lengths).
 */
export function FunnelBars({ stages, color = "var(--color-signal)" }: { stages: { label: string; value: number; note?: ReactNode }[]; color?: string }) {
  const top = Math.max(1, stages[0]?.value ?? 0);
  return (
    <ol className="space-y-3.5">
      {stages.map((s, i) => {
        const prev = i > 0 ? stages[i - 1].value : null;
        return (
          <li key={s.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-ink-2">{s.label}</span>
              <span className="flex items-baseline gap-2">
                <span className="font-mono text-ink tabular-nums">{fmtInt(s.value)}</span>
                <span className="w-12 text-right font-mono text-xs text-ink-3 tabular-nums">
                  {prev === null ? "" : prev > 0 ? fmtPct(s.value / prev) : "—"}
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden>
              <div className="h-full rounded-full" style={{ width: `${(s.value / top) * 100}%`, background: color }} />
            </div>
            {s.note && <p className="mt-1 text-xs text-ink-3">{s.note}</p>}
          </li>
        );
      })}
    </ol>
  );
}

export function Reasons({ items, empty, tone = "quiet" }: { items: { reason: string; n: number }[]; empty: string; tone?: "quiet" | "bad" }) {
  if (!items.length) return <p className="text-sm text-ink-3">{empty}</p>;
  return (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {items.map((r) => (
        <li key={r.reason} className="flex items-baseline gap-3 px-3.5 py-2.5 text-sm">
          <span className={clsx("min-w-0 flex-1 break-words", tone === "bad" ? "text-bad" : "text-ink-2")}>{r.reason}</span>
          <span className="shrink-0 font-mono text-ink tabular-nums">{fmtInt(r.n)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Small label + figure, for dense strips inside one card. */
export function Figure({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "bad" | "good" }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[13px] text-ink-3">{label}</p>
      <p
        className={clsx(
          "mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums",
          tone === "bad" ? "text-bad" : tone === "good" ? "text-good" : "text-ink",
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 truncate text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

/** "bounced", "clicked", "opened", "delivered": the furthest thing Resend reported, if anything. */
export function DeliveryNote({
  m,
  block = false,
}: {
  m: { deliveredAt?: Date | null; openedAt?: Date | null; clickedAt?: Date | null; bouncedAt?: Date | null; complainedAt?: Date | null };
  /** on its own line (under a status pill) instead of " · label" inline */
  block?: boolean;
}) {
  const [label, bad] = m.complainedAt
    ? ["marked as spam", true]
    : m.bouncedAt
      ? ["bounced", true]
      : m.clickedAt
        ? ["clicked", false]
        : m.openedAt
          ? ["opened", false]
          : m.deliveredAt
            ? ["delivered", false]
            : [null, false];
  if (!label) return null;
  if (block) return <span className={clsx("mt-1 block pl-1 text-xs whitespace-nowrap", bad ? "text-bad" : "text-ink-3")}>{label}</span>;
  return <span className={clsx(bad ? "text-bad" : "text-ink-3")}> · {label}</span>;
}
