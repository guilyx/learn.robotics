"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { useSession } from "@/lib/session-client";
import {
  connectNotifications,
  dismissToast,
  markAllNotificationsRead,
  markNotificationsRead,
  useNotifications,
} from "@/lib/notifications/client";
import type { NotificationItem } from "@/lib/notifications/meta";
import { AllCaughtUp, KindIcon, NotificationRow } from "./parts";

/** Header bell: unread count, a panel with the latest, and toasts for what arrives while you're here. */
export function NotificationBell() {
  const { user } = useSession();
  const { status, items, unread, toasts } = useNotifications();
  const [open, setOpen] = useState(false);
  const [ring, setRing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const prevUnread = useRef<number | null>(null);
  const router = useRouter();

  useEffect(() => connectNotifications(user?.id ?? null), [user?.id]);

  // A little ring when the count goes up while you're here (not on first load).
  useEffect(() => {
    if (status !== "ready") return;
    if (prevUnread.current !== null && unread > prevUnread.current) {
      setRing(true);
      const t = setTimeout(() => setRing(false), 1000);
      prevUnread.current = unread;
      return () => clearTimeout(t);
    }
    prevUnread.current = unread;
  }, [unread, status]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!user) return null;

  const openItem = (n: NotificationItem) => {
    setOpen(false);
    dismissToast(n.id);
    if (!n.readAt) void markNotificationsRead([n.id]);
    if (n.href) router.push(n.href);
  };

  const label = unread ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <>
      <div ref={root} className="relative">
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label={label}
          title={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={clsx(
            "relative grid size-9 place-items-center rounded-full border text-ink-2 transition hover:border-ink-3 hover:text-ink",
            open ? "border-ink-3 text-ink" : "border-line-strong",
          )}
        >
          <svg
            viewBox="0 0 20 20"
            className={clsx("size-4 origin-[50%_15%]", ring && "motion-safe:animate-bell")}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5.2 13.6V9a4.8 4.8 0 0 1 9.6 0v4.6l1.4 1.6H3.8z" />
            <path d="M8.3 17.2a1.8 1.8 0 0 0 3.4 0" />
          </svg>
          {unread > 0 && (
            <span
              aria-hidden
              className="absolute -top-1 -right-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-signal px-1 font-mono text-[10.5px] leading-none font-semibold text-signal-ink ring-2 ring-bg"
            >
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>

        {open && (
          <div
            role="dialog"
            aria-label="Notifications"
            className="fixed inset-x-3 top-[4.25rem] z-50 animate-fade-up overflow-hidden rounded-2xl border border-line-strong bg-surface-2 shadow-xl shadow-black/10 sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-[24rem] sm:origin-top-right"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <p className="text-[15px] font-semibold text-ink">
                Notifications
                {unread > 0 && <span className="ml-2 rounded-full bg-signal/12 px-2 py-0.5 font-mono text-[11px] text-signal">{unread} new</span>}
              </p>
              <button
                onClick={() => void markAllNotificationsRead()}
                disabled={!unread}
                className="text-[13px] font-medium text-ink-2 transition hover:text-ink disabled:opacity-40 disabled:hover:text-ink-2"
              >
                Mark all read
              </button>
            </div>
            <div className="max-h-[min(28rem,65vh)] overflow-y-auto overscroll-contain p-1.5">
              {status === "loading" && !items.length ? (
                <div className="space-y-2 p-2" aria-label="Loading">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex gap-3 rounded-xl p-2">
                      <span className="size-8 animate-pulse rounded-full bg-surface-3" />
                      <span className="flex-1 space-y-2 pt-1">
                        <span className="block h-3 w-3/4 animate-pulse rounded bg-surface-3" />
                        <span className="block h-3 w-1/2 animate-pulse rounded bg-surface-3" />
                      </span>
                    </div>
                  ))}
                </div>
              ) : items.length ? (
                items.slice(0, 8).map((n) => <NotificationRow key={n.id} n={n} onOpen={openItem} compact />)
              ) : (
                <AllCaughtUp />
              )}
            </div>
            <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[13px]">
              <Link href="/notifications" onClick={() => setOpen(false)} className="font-medium text-signal hover:underline">
                See all
              </Link>
              <Link href="/account#notifications" onClick={() => setOpen(false)} className="text-ink-3 hover:text-ink">
                Settings
              </Link>
            </div>
          </div>
        )}
      </div>
      {/* On <body>: the header's backdrop blur would otherwise trap "fixed" inside it. */}
      {createPortal(<Toasts toasts={toasts} onOpen={openItem} />, document.body)}
    </>
  );
}

/** What arrived while you were here: bottom corner, gone after 8 s or a click. */
function Toasts({ toasts, onOpen }: { toasts: NotificationItem[]; onOpen: (n: NotificationItem) => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5">
      {toasts.map((t) => (
        <Toast key={t.id} n={t} onOpen={onOpen} />
      ))}
    </div>
  );
}

function Toast({ n, onOpen }: { n: NotificationItem; onOpen: (n: NotificationItem) => void }) {
  const [hover, setHover] = useState(false);
  useEffect(() => {
    if (hover) return;
    const t = setTimeout(() => dismissToast(n.id), 8000);
    return () => clearTimeout(t);
  }, [n.id, hover]);
  return (
    <div
      role="status"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="pointer-events-auto flex w-full animate-fade-up items-start gap-3 rounded-2xl border border-line-strong bg-surface-2 p-3.5 shadow-xl shadow-black/10 sm:w-[22rem]"
    >
      <KindIcon kind={n.kind} />
      <button type="button" onClick={() => onOpen(n)} className="min-w-0 flex-1 text-left">
        <span className="block text-[14.5px] leading-snug font-semibold text-ink">{n.title}</span>
        {n.body && <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-ink-3">{n.body}</span>}
      </button>
      <button
        type="button"
        onClick={() => dismissToast(n.id)}
        aria-label="Dismiss"
        className="-mt-1 -mr-1 grid size-7 shrink-0 place-items-center rounded-full text-ink-3 transition hover:bg-surface-3 hover:text-ink"
      >
        <svg viewBox="0 0 20 20" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
          <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
        </svg>
      </button>
    </div>
  );
}
