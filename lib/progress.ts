"use client";

/**
 * Learner progress, stored in localStorage for now.
 *
 * Everything goes through this module so that swapping localStorage for the
 * database (once accounts exist) only touches this file: keep the same hooks,
 * sync to /api/progress behind them.
 */

import { useSyncExternalStore } from "react";
import type { Level } from "@/content/curriculum";

export interface ProgressState {
  v: 1;
  level: Level | null;
  /** lessonId → completion timestamp */
  completed: Record<string, number>;
  /** Where the learner was last, for "continue where you left off". */
  last: { id: string; step: number; at: number } | null;
}

const KEY = "learnrobotics:progress:v1";
const EMPTY: ProgressState = { v: 1, level: null, completed: {}, last: null };

let state: ProgressState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();
/** Fired only for changes made on this device (not for state pulled from the server). */
const localListeners = new Set<(s: ProgressState) => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) state = { ...EMPTY, ...JSON.parse(raw) };
  } catch {
    state = EMPTY;
  }
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    loaded = false;
    load();
    emit();
  });
}

function emit() {
  listeners.forEach((l) => l());
}

function write(next: ProgressState) {
  state = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode / quota — progress just won't persist */
  }
  emit();
}

function update(fn: (s: ProgressState) => ProgressState) {
  load();
  write(fn(state));
  localListeners.forEach((l) => l(state));
}

/** Current progress (loads from localStorage on first call). */
export function getProgress() {
  load();
  return state;
}

/** Subscribe to changes made on this device. Used by the account sync. */
export function onLocalProgressChange(cb: (s: ProgressState) => void) {
  localListeners.add(cb);
  return () => localListeners.delete(cb);
}

/** Replace local progress with a merged copy from the server (doesn't trigger a sync back). */
export function applyRemoteProgress(next: ProgressState) {
  load();
  write(next);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => {
  load();
  return state;
};
const getServerSnapshot = () => EMPTY;

export function useProgress() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

const noopSubscribe = () => () => {};
/** False during SSR + hydration, true after. Use to avoid flashing default state. */
export function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

export function useLevel(): { level: Level; chosen: boolean } {
  const p = useProgress();
  return { level: p.level ?? "explorer", chosen: p.level !== null };
}

export const progress = {
  setLevel(level: Level) {
    update((s) => ({ ...s, level }));
  },
  complete(id: string) {
    update((s) => ({ ...s, completed: { ...s.completed, [id]: s.completed[id] ?? Date.now() } }));
  },
  uncomplete(id: string) {
    update((s) => {
      const completed = { ...s.completed };
      delete completed[id];
      return { ...s, completed };
    });
  },
  visit(id: string, step: number) {
    update((s) => ({ ...s, last: { id, step, at: Date.now() } }));
  },
  reset() {
    update(() => EMPTY);
  },
};

/* ── saved code: see lib/code-store.ts (synced to the account by lib/code-sync.ts) ── */

export { loadCode, saveCode } from "./code-store";

/** Small stable hash for keying code cells by their starting contents. */
export function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
