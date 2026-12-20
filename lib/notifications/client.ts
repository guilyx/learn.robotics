"use client";

/**
 * The bell's data, shared by every component that shows it (header bell, toasts, the
 * /notifications page). One store per tab:
 *   - loads when someone is signed in, then every 60 s while the tab is visible,
 *     and right away when the tab comes back into focus;
 *   - refreshes when the app says something may have changed (refreshNotifications(),
 *     e.g. after progress syncs, since finishing a chapter creates one);
 *   - anything new that turns up after the first load becomes a toast.
 */

import { useSyncExternalStore } from "react";
import type { NotificationItem } from "./meta";

type State = {
  status: "idle" | "loading" | "ready" | "error";
  items: NotificationItem[];
  unread: number;
  toasts: NotificationItem[];
};

const POLL_MS = 60_000;
const EVENT = "learnrobotics:notifications";
const EMPTY: State = { status: "idle", items: [], unread: 0, toasts: [] };

let state: State = EMPTY;
let userKey: string | null = null;
let known = new Set<string>();
let timer: ReturnType<typeof setInterval> | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

async function load() {
  if (!userKey) return;
  if (inflight) return inflight;
  const key = userKey;
  inflight = (async () => {
    try {
      const res = await fetch("/api/notifications?limit=12", { cache: "no-store", credentials: "same-origin" });
      if (!res.ok || key !== userKey) return;
      const data = (await res.json()) as { items: NotificationItem[]; unread: number };
      const first = state.status !== "ready";
      // New since we last looked, unread, and not something you just did yourself here (chapters celebrate in the lesson).
      const fresh = first ? [] : data.items.filter((n) => !known.has(n.id) && !n.readAt && n.kind !== "chapter");
      known = new Set([...known, ...data.items.map((n) => n.id)]);
      set({ status: "ready", items: data.items, unread: data.unread, toasts: [...state.toasts, ...fresh].slice(-3) });
    } catch {
      if (state.status !== "ready") set({ status: "error" });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

const onVisible = () => document.visibilityState === "visible" && void load();
const onEvent = () => void load();

/** Start (or stop, with null) for the signed-in learner. Called by the bell. */
export function connectNotifications(userId: string | null) {
  if (userId === userKey) return;
  userKey = userId;
  known = new Set();
  if (timer) clearInterval(timer);
  timer = null;
  document.removeEventListener("visibilitychange", onVisible);
  window.removeEventListener("focus", onVisible);
  window.removeEventListener(EVENT, onEvent);
  set(EMPTY);
  if (!userId) return;
  set({ status: "loading" });
  void load();
  timer = setInterval(() => document.visibilityState === "visible" && void load(), POLL_MS);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  window.addEventListener(EVENT, onEvent);
}

/** Ask every bell in this tab to check now. */
export function refreshNotifications() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

async function post(body: unknown) {
  const res = await fetch("/api/notifications/read", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  if (!res.ok) return null;
  return ((await res.json()) as { unread: number }).unread;
}

export async function markNotificationsRead(ids: string[]) {
  const now = new Date().toISOString();
  const wasUnread = state.items.filter((n) => ids.includes(n.id) && !n.readAt).length;
  // Optimistic: the dot goes away at once.
  set({
    items: state.items.map((n) => (ids.includes(n.id) && !n.readAt ? { ...n, readAt: now } : n)),
    unread: Math.max(0, state.unread - wasUnread),
    toasts: state.toasts.filter((t) => !ids.includes(t.id)),
  });
  const unread = await post({ ids });
  if (unread !== null) set({ unread });
}

export async function markAllNotificationsRead() {
  const now = new Date().toISOString();
  set({ items: state.items.map((n) => (n.readAt ? n : { ...n, readAt: now })), unread: 0, toasts: [] });
  const unread = await post({ all: true });
  if (unread !== null) set({ unread });
}

export function dismissToast(id: string) {
  set({ toasts: state.toasts.filter((t) => t.id !== id) });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useNotifications(): State {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}

/** "3 min ago", "yesterday", "12 Mar". */
export function when(iso: string, now = Date.now()) {
  const t = new Date(iso).getTime();
  const m = Math.round((now - t) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
