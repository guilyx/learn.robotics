"use client";

/**
 * Tiny, privacy-light learning analytics: which lesson steps get viewed and completed.
 * No third parties, no fingerprinting. A random id in localStorage groups a signed-out
 * learner's events; signed-in events are linked to the account on the server.
 */

type Kind = "step_view" | "lesson_complete";
type Ev = { kind: Kind; lessonId: string; step: number };

const ANON_KEY = "learnrobotics:anon";
let queue: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let hooked = false;

function anonId() {
  try {
    let id = localStorage.getItem(ANON_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(ANON_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!queue.length) return;
  const body = JSON.stringify({ anonId: anonId(), events: queue.slice(0, 50) });
  queue = queue.slice(50);
  const blob = new Blob([body], { type: "application/json" });
  if (!(navigator.sendBeacon && navigator.sendBeacon("/api/events", blob))) {
    void fetch("/api/events", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
  }
  if (queue.length) flush();
}

export function track(kind: Kind, lessonId: string, step = 0) {
  if (typeof window === "undefined") return;
  queue.push({ kind, lessonId, step });
  if (!hooked) {
    hooked = true;
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
    window.addEventListener("pagehide", flush);
  }
  if (!timer) timer = setTimeout(flush, 4000);
}
