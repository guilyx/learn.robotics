"use client";

/**
 * Keeps local progress and the account in step once someone signs in.
 *  - On sign-in: pull the account's progress, merge with this device (completions are a union,
 *    keeping the earliest date), save the merge locally and push it back.
 *  - After that: every local change is pushed (debounced).
 * Signed-out learners keep using localStorage only.
 */

import { useEffect } from "react";
import { applyRemoteProgress, getProgress, onLocalProgressChange, type ProgressState } from "@/lib/progress";
import { useSession } from "@/lib/session-client";
import { refreshNotifications } from "@/lib/notifications/client";
import { startCodeSync } from "@/lib/code-sync";
import type { Level } from "@/content/curriculum";

type Remote = { level: Level | null; completed: Record<string, number>; last: ProgressState["last"] };

export function mergeProgress(local: ProgressState, remote: Remote): ProgressState {
  const completed = { ...remote.completed };
  for (const [id, at] of Object.entries(local.completed)) completed[id] = completed[id] ? Math.min(completed[id], at) : at;
  const last = !local.last ? remote.last : !remote.last ? local.last : local.last.at >= remote.last.at ? local.last : remote.last;
  return { v: 1, level: remote.level ?? local.level, completed, last };
}

async function push(s: ProgressState) {
  const res = await fetch("/api/progress", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ level: s.level, completed: s.completed, last: s.last, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    keepalive: true,
  });
  if (!res.ok) throw new Error(String(res.status));
  // Finishing a chapter adds a notification: let the bell know (only when the count of finished projects grows).
  const projects = Object.keys(s.completed).filter((id) => id.endsWith("/project")).length;
  if (projects > pushedProjects && pushedProjects >= 0) refreshNotifications();
  pushedProjects = projects;
}
let pushedProjects = -1;

export function ProgressSync() {
  const { status, user } = useSession();
  const userId = user?.id;

  useEffect(() => {
    if (status !== "signed-in" || !userId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    (async () => {
      try {
        const res = await fetch("/api/progress", { cache: "no-store", credentials: "same-origin" });
        if (!res.ok || !alive) return;
        const remote = (await res.json()) as Remote;
        const merged = mergeProgress(getProgress(), remote);
        applyRemoteProgress(merged);
        await push(merged);
      } catch {
        /* offline: local progress keeps working, next change retries */
      }
    })();

    const stopCode = startCodeSync(userId);
    const off = onLocalProgressChange((s) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void push(s).catch(() => {}), 800);
    });
    return () => {
      alive = false;
      stopCode();
      off();
      if (timer) clearTimeout(timer);
    };
  }, [status, userId]);

  return null;
}
