"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { markAllNotificationsRead, markNotificationsRead, useNotifications } from "@/lib/notifications/client";
import type { NotificationItem } from "@/lib/notifications/meta";
import { AllCaughtUp, NotificationRow } from "./parts";

/** Today / Yesterday / This week / Earlier, in the learner's own time. */
function group(items: NotificationItem[]) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const t0 = start.getTime();
  const day = 86_400_000;
  const label = (iso: string) => {
    const t = new Date(iso).getTime();
    if (t >= t0) return "Today";
    if (t >= t0 - day) return "Yesterday";
    if (t >= t0 - 6 * day) return "This week";
    return "Earlier";
  };
  const out: { label: string; items: NotificationItem[] }[] = [];
  for (const n of items) {
    const l = label(n.createdAt);
    if (out.at(-1)?.label !== l) out.push({ label: l, items: [] });
    out.at(-1)!.items.push(n);
  }
  return out;
}

export function NotificationsList({ initial, nextBefore: firstNext, unread: firstUnread }: { initial: NotificationItem[]; nextBefore: string | null; unread: number }) {
  const router = useRouter();
  const live = useNotifications();
  const [items, setItems] = useState(initial);
  const [nextBefore, setNextBefore] = useState(firstNext);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(false);

  // Anything the bell picks up while this page is open joins the top of the list.
  useEffect(() => {
    if (live.status !== "ready") return;
    setItems((cur) => {
      const have = new Set(cur.map((n) => n.id));
      const add = live.items.filter((n) => !have.has(n.id) && new Date(n.createdAt) > new Date(cur[0]?.createdAt ?? 0));
      const readNow = new Map(live.items.filter((n) => n.readAt).map((n) => [n.id, n.readAt]));
      const merged = cur.map((n) => (!n.readAt && readNow.get(n.id) ? { ...n, readAt: readNow.get(n.id)! } : n));
      return add.length ? [...add, ...merged] : merged;
    });
  }, [live.status, live.items]);

  const unread = live.status === "ready" ? live.unread : firstUnread;
  const shown = useMemo(() => (filter === "unread" ? items.filter((n) => !n.readAt) : items), [items, filter]);

  const open = (n: NotificationItem) => {
    if (!n.readAt) {
      setItems((cur) => cur.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
      void markNotificationsRead([n.id]);
    }
    if (n.href) router.push(n.href);
  };

  const more = async () => {
    if (!nextBefore) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/notifications?limit=20&before=${encodeURIComponent(nextBefore)}`, { cache: "no-store" });
      const data = (await res.json()) as { items: NotificationItem[]; nextBefore: string | null };
      setItems((cur) => [...cur, ...data.items.filter((n) => !cur.some((c) => c.id === n.id))]);
      setNextBefore(data.nextBefore);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Show" className="inline-flex rounded-full border border-line-strong p-1">
          {(["all", "unread"] as const).map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={clsx("h-8 rounded-full px-4 text-sm font-medium transition", filter === f ? "bg-ink text-bg" : "text-ink-2 hover:text-ink")}
            >
              {f === "all" ? "All" : `Unread${unread ? ` · ${unread}` : ""}`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4 text-sm">
          <button
            onClick={() => {
              setItems((cur) => cur.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() })));
              void markAllNotificationsRead();
            }}
            disabled={!unread}
            className="font-medium text-ink-2 transition hover:text-ink disabled:opacity-40"
          >
            Mark all read
          </button>
          <Link href="/account#notifications" className="text-ink-3 hover:text-ink">
            Settings
          </Link>
        </div>
      </div>

      <div className="card mt-6 p-2 sm:p-3">
        {shown.length ? (
          group(shown).map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="px-3 pt-3 pb-1 text-[11px] font-semibold tracking-[0.18em] text-ink-3 uppercase">{g.label}</h2>
              {g.items.map((n) => (
                <NotificationRow key={n.id} n={n} onOpen={open} />
              ))}
            </section>
          ))
        ) : (
          <AllCaughtUp className="py-16" />
        )}
      </div>

      {filter === "all" && nextBefore && (
        <div className="mt-5 text-center">
          <button
            onClick={more}
            disabled={loading}
            className="h-10 rounded-full border border-line-strong px-5 text-sm font-medium text-ink transition hover:border-ink-3 disabled:opacity-50"
          >
            {loading ? "Loading…" : "Show older"}
          </button>
        </div>
      )}
    </div>
  );
}

/** On a message page: mark it read (and the bell with it). */
export function MarkRead({ id, unread }: { id: string; unread: boolean }) {
  useEffect(() => {
    if (unread) void markNotificationsRead([id]);
  }, [id, unread]);
  return null;
}
