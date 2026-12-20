"use client";

import clsx from "clsx";
import { NOTIFICATION_KINDS, type NotificationItem, type NotificationKind } from "@/lib/notifications/meta";
import { when } from "@/lib/notifications/client";

const PATHS: Record<(typeof NOTIFICATION_KINDS)[NotificationKind]["icon"], React.ReactNode> = {
  clock: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M10 6.5V10l2.4 1.6" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="4.5" width="13" height="12" rx="2.5" />
      <path d="M3.5 8.5h13M7 3v3M13 3v3" />
    </>
  ),
  chart: <path d="M4 16V9.5M8.5 16V5M13 16v-4.5M16.5 16V7.5" />,
  check: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="m7.2 10.2 2 2 3.8-4.2" />
    </>
  ),
  spark: <path d="M10 3.2v3.2M10 13.6v3.2M3.2 10h3.2M13.6 10h3.2M6.2 6.2l1.6 1.6M12.2 12.2l1.6 1.6M6.2 13.8l1.6-1.6M12.2 7.8l1.6-1.6" />,
  key: (
    <>
      <circle cx="7" cy="12.5" r="3" />
      <path d="m9.2 10.4 6.3-6.3M13.2 6.4l1.8 1.8M11.6 8l1.4 1.4" />
    </>
  ),
};

/** A kind's icon in a soft disc of its colour. */
export function KindIcon({ kind, size = 32 }: { kind: NotificationKind; size?: number }) {
  const k = NOTIFICATION_KINDS[kind] ?? NOTIFICATION_KINDS.campaign;
  const c = `var(--color-${k.color})`;
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full"
      style={{ width: size, height: size, color: c, background: `color-mix(in oklab, ${c} 13%, transparent)` }}
    >
      <svg viewBox="0 0 20 20" width={size * 0.55} height={size * 0.55} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        {PATHS[k.icon]}
      </svg>
    </span>
  );
}

/** One notification: icon, title, a line or two, when. Unread ones are brighter with a dot. */
export function NotificationRow({ n, onOpen, compact = false }: { n: NotificationItem; onOpen: (n: NotificationItem) => void; compact?: boolean }) {
  const unread = !n.readAt;
  return (
    <button
      type="button"
      onClick={() => onOpen(n)}
      className={clsx(
        "group flex w-full items-start gap-3 rounded-xl px-3 text-left transition hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:outline-none",
        compact ? "py-2.5" : "py-3.5",
      )}
    >
      <KindIcon kind={n.kind} />
      <span className="min-w-0 flex-1">
        <span className={clsx("block text-[14.5px] leading-snug", unread ? "font-semibold text-ink" : "font-medium text-ink-2")}>{n.title}</span>
        {n.body && <span className={clsx("mt-0.5 block text-[13px] leading-snug text-ink-3", compact && "line-clamp-2")}>{n.body}</span>}
        <span className="mt-1 block text-[11.5px] text-ink-3">
          <time dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString()}>
            {when(n.createdAt)}
          </time>
          <span aria-hidden> · </span>
          {NOTIFICATION_KINDS[n.kind]?.label ?? "Notice"}
        </span>
      </span>
      <span
        aria-label={unread ? "Unread" : undefined}
        className={clsx("mt-1.5 size-2 shrink-0 rounded-full transition", unread ? "bg-signal" : "bg-transparent")}
      />
    </button>
  );
}

/** Nothing to show: the ball resting at the bottom of the valley (the logo's idea). */
export function AllCaughtUp({ className }: { className?: string }) {
  return (
    <div className={clsx("flex flex-col items-center px-6 py-10 text-center", className)}>
      <svg viewBox="0 0 120 56" className="h-12 w-28" fill="none" aria-hidden>
        <path d="M6 10 C 34 10, 40 46, 60 46 S 86 10, 114 10" stroke="var(--color-line-strong)" strokeWidth="2" strokeLinecap="round" />
        <circle cx="60" cy="39" r="6" fill="var(--color-signal)" />
      </svg>
      <p className="mt-3 text-[15px] font-semibold text-ink">All caught up</p>
      <p className="mt-1 max-w-[16rem] text-[13px] text-ink-3">Reminders, your week and chapter news show up here.</p>
    </div>
  );
}
