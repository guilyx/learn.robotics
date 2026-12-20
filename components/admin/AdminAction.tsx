"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";

/** POST (or DELETE) to an admin API, then refresh the page. Optional inline confirm step. */
export function AdminAction({
  url,
  method = "POST",
  label,
  busyLabel = "Working…",
  done,
  confirm,
  confirmLabel,
  tone = "neutral",
  size = "sm",
  redirectTo,
  className,
}: {
  url: string;
  method?: "POST" | "DELETE";
  label: string;
  busyLabel?: string;
  /** message shown after it worked */
  done?: string;
  /** when set, the first click asks this question inline */
  confirm?: string;
  confirmLabel?: string;
  tone?: "neutral" | "danger" | "primary";
  size?: "xs" | "sm";
  redirectTo?: string;
  className?: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<{ kind: "idle" | "asking" | "busy" | "ok" | "error"; msg?: string }>({ kind: "idle" });

  async function run() {
    setState({ kind: "busy" });
    try {
      const res = await fetch(url, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: method === "POST" ? "{}" : undefined,
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setState({ kind: "ok", msg: done });
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch (e) {
      setState({ kind: "error", msg: (e as Error).message });
    }
  }

  const btn = clsx(
    "inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium transition disabled:opacity-50",
    size === "xs" ? "h-7 px-2.5 text-xs" : "h-8 px-3.5 text-[13px]",
    tone === "primary" && "bg-signal font-semibold text-signal-ink hover:brightness-110",
    tone === "danger" && "border border-line-strong text-ink-2 hover:border-bad hover:bg-bad/8 hover:text-bad",
    tone === "neutral" && "border border-line-strong text-ink-2 hover:border-ink-3 hover:text-ink",
  );

  return (
    <span className={clsx("inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1", className)}>
      {state.kind === "asking" ? (
        <span role="group" aria-label="Confirm" className="inline-flex flex-wrap items-center gap-2 text-xs text-ink-2">
          <span>{confirm}</span>
          <button type="button" onClick={run} className={clsx(btn, tone === "danger" && "border-bad text-bad")}>
            {confirmLabel ?? label}
          </button>
          <button type="button" onClick={() => setState({ kind: "idle" })} className="text-ink-3 underline-offset-2 hover:text-ink hover:underline">
            Keep it
          </button>
        </span>
      ) : (
        <button type="button" disabled={state.kind === "busy"} onClick={() => (confirm ? setState({ kind: "asking" }) : run())} className={btn}>
          {state.kind === "busy" ? busyLabel : label}
        </button>
      )}
      {state.msg && (state.kind === "ok" || state.kind === "error") && (
        <span role="status" className={clsx("text-xs", state.kind === "error" ? "text-bad" : "text-good")}>
          <span aria-hidden>{state.kind === "error" ? "✗ " : "✓ "}</span>
          {state.msg}
        </span>
      )}
    </span>
  );
}
