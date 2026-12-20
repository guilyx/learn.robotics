"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";

type Result = {
  ran: boolean;
  scheduled?: { reminders: number; plans: number; digests: number; nudges: number; campaign: number };
  sent?: number;
  skipped?: number;
  failed?: number;
  retried?: number;
  error?: string;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What one scheduler run did, in a sentence. */
export function describeTick(r: Result) {
  if (!r.ran) return "Another run was already in progress.";
  const s = r.scheduled ?? { reminders: 0, plans: 0, digests: 0, nudges: 0, campaign: 0 };
  const queued = [
    s.reminders && plural(s.reminders, "reminder"),
    s.plans && plural(s.plans, "weekly plan"),
    s.digests && plural(s.digests, "digest"),
    s.nudges && plural(s.nudges, "nudge"),
    s.campaign && plural(s.campaign, "campaign email"),
  ].filter(Boolean);
  const sent = [`sent ${r.sent ?? 0}`, `skipped ${r.skipped ?? 0}`, `failed ${r.failed ?? 0}`];
  if (r.retried) sent.push(`${r.retried} will retry`);
  return `${queued.length ? `Queued ${queued.join(", ")}` : "Nothing new to queue"} · ${sent.join(", ")}.`;
}

/** "Run scheduler now" (POST /api/admin/tick), then shows what it did. */
export function RunScheduler({ className }: { className?: string }) {
  const router = useRouter();
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "error"; msg?: string }>({ kind: "idle" });

  async function run() {
    setState({ kind: "busy" });
    try {
      const res = await fetch("/api/admin/tick", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: "{}" });
      const data = (await res.json().catch(() => ({}))) as Result;
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setState({ kind: "ok", msg: describeTick(data) });
      router.refresh();
    } catch (e) {
      setState({ kind: "error", msg: (e as Error).message });
    }
  }

  return (
    <div className={clsx("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5", className)}>
      <button
        type="button"
        onClick={run}
        disabled={state.kind === "busy"}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-ink px-4 text-[13px] font-semibold text-bg transition hover:bg-signal hover:text-signal-ink disabled:opacity-60"
      >
        <svg
          viewBox="0 0 20 20"
          className={clsx("size-4", state.kind === "busy" && "animate-spin")}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M16 10a6 6 0 1 1-1.8-4.3" />
          <path d="M16 3.5v3h-3" />
        </svg>
        {state.kind === "busy" ? "Running…" : "Run scheduler now"}
      </button>
      {state.msg && (
        <span role="status" className={clsx("min-w-0 text-xs", state.kind === "error" ? "text-bad" : "text-ink-2")}>
          <span aria-hidden className={state.kind === "error" ? "text-bad" : "text-good"}>
            {state.kind === "error" ? "✗ " : "✓ "}
          </span>
          {state.msg}
        </span>
      )}
    </div>
  );
}
