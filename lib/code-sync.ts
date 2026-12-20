"use client";

/**
 * Keeps exercise code in step with the account (signed-in learners only).
 *
 *   sign-in  pull everything, merge key by key (the newest edit wins, resets included),
 *            push what this device has newer. If this device last synced with a different
 *            account, its saved code is dropped first: it's already on that account, and it
 *            shouldn't end up in this one.
 *   editing  each change is pushed ~1 s after typing stops; leaving the page flushes at once.
 *   focus    coming back to the tab pulls what other devices saved meanwhile; open editors update.
 */

import { useSyncExternalStore } from "react";
import { applyRemoteCode, clearLocalCode, codeOwner, codeTime, listLocalCode, loadCode, onLocalCodeChange, setCodeOwner, type CodeItem } from "./code-store";

export type CodeSyncStatus = "off" | "syncing" | "saved" | "offline";

let status: CodeSyncStatus = "off";
const listeners = new Set<() => void>();
const setStatus = (s: CodeSyncStatus) => {
  if (s === status) return;
  status = s;
  listeners.forEach((l) => l());
};

export function useCodeSyncStatus() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => status,
    () => "off" as const,
  );
}

async function pull(since = 0) {
  const res = await fetch(`/api/code${since ? `?since=${since}` : ""}`, { cache: "no-store", credentials: "same-origin" });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as { items: CodeItem[]; now: number };
}

async function push(items: CodeItem[], keepalive = false) {
  for (let i = 0; i < items.length; i += 200) {
    const res = await fetch("/api/code", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ items: items.slice(i, i + 200) }),
      keepalive,
    });
    if (!res.ok) throw new Error(String(res.status));
  }
}

/** Pure merge: what to take from the account, and what to send it. */
export function mergeCode(local: CodeItem[], remote: CodeItem[]) {
  const mine = new Map(local.map((i) => [i.key, i]));
  const theirs = new Map(remote.map((i) => [i.key, i]));
  const take: CodeItem[] = [];
  const send: CodeItem[] = [];
  for (const key of new Set([...mine.keys(), ...theirs.keys()])) {
    const a = mine.get(key);
    const b = theirs.get(key);
    if (!b) {
      if (a && a.code !== null) send.push(a);
    } else if (!a) {
      if (b.code !== null) take.push(b);
    } else if (a.at > b.at) send.push(a);
    else if (b.at > a.at) take.push(b);
  }
  return { take, send };
}

let lastPull = 0;
const pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush(keepalive = false) {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!pending.size) return;
  const keys = [...pending];
  pending.clear();
  setStatus("syncing");
  try {
    await push(
      keys.map((key) => ({ key, code: loadCode(key), at: codeTime(key) })),
      keepalive,
    );
    setStatus(pending.size ? "syncing" : "saved");
  } catch {
    keys.forEach((k) => pending.add(k));
    setStatus("offline");
  }
}

/** Pull what other devices saved since we last looked; take what's newer than ours. */
async function pullChanges() {
  try {
    // A little overlap, so nothing slips between two requests.
    const { items, now } = await pull(Math.max(1, lastPull - 5_000));
    lastPull = now;
    applyRemoteCode(items.filter((i) => i.at > codeTime(i.key) && !pending.has(i.key)));
  } catch {
    /* offline: next focus tries again */
  }
}

/** Start syncing for this learner. Returns a stop function. */
export function startCodeSync(userId: string) {
  let alive = true;
  setStatus("syncing");
  (async () => {
    try {
      if (codeOwner() && codeOwner() !== userId) clearLocalCode();
      const { items, now } = await pull();
      if (!alive) return;
      lastPull = now;
      setCodeOwner(userId);
      const { take, send } = mergeCode(listLocalCode(), items);
      applyRemoteCode(take);
      if (send.length) await push(send);
      setStatus("saved");
    } catch {
      if (alive) setStatus("offline");
    }
  })();

  const offLocal = onLocalCodeChange((key) => {
    pending.add(key);
    setStatus("syncing");
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), 1000);
  });
  const onVisibility = () => {
    if (document.visibilityState === "hidden") void flush(true);
    else void pullChanges();
  };
  const onLeave = () => void flush(true);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onLeave);
  window.addEventListener("focus", onVisibility);

  return () => {
    alive = false;
    void flush(true);
    offLocal();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onLeave);
    window.removeEventListener("focus", onVisibility);
    setStatus("off");
  };
}
