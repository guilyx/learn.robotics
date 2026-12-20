"use client";

/**
 * Who's signed in, from the browser's side. One fetch of /api/auth/me per page load,
 * shared by every component through useSession().
 */

import { useSyncExternalStore } from "react";

export interface ClientUser {
  id: string;
  email: string;
  name: string | null;
  level: string | null;
  role: string;
  passkeys: number;
  emailPrefs: { progress: boolean; nudges: boolean; news: boolean; reminders?: boolean; plan?: boolean };
}

type State = { status: "loading" | "signed-in" | "signed-out"; user: ClientUser | null };

let state: State = { status: "loading", user: null };
let started = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export async function refreshSession() {
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" });
    const data = (await res.json()) as { user: ClientUser | null };
    state = data.user ? { status: "signed-in", user: data.user } : { status: "signed-out", user: null };
  } catch {
    state = { status: "signed-out", user: null };
  }
  emit();
  return state;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!started) {
    started = true;
    void refreshSession();
  }
  return () => listeners.delete(cb);
}

const SERVER: State = { status: "loading", user: null };

export function useSession(): State {
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}

export async function signOut() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  state = { status: "signed-out", user: null };
  emit();
}

/** POST JSON to our API; throws an Error with the server's friendly message on failure. */
export async function api<T = unknown>(path: string, data?: unknown, method = "POST"): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: data === undefined ? undefined : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
    credentials: "same-origin",
  });
  const out = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(out.error ?? "Something went wrong.");
  return out;
}
