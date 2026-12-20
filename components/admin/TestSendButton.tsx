"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";

/** "Send test to me": sends this template, with sample data, to the signed-in admin. */
export function TestSendButton({ template, variant, to }: { template: string; variant?: string; to: string }) {
  const router = useRouter();
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "error"; msg?: string }>({ kind: "idle" });

  async function send() {
    setState({ kind: "busy" });
    try {
      const res = await fetch("/api/admin/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ template, variant }),
      });
      const data = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setState({
        kind: "ok",
        msg: data.status === "sent" ? `Sent to ${to}` : "Logged only (no RESEND_API_KEY). Check the server console.",
      });
      router.refresh();
    } catch (e) {
      setState({ kind: "error", msg: (e as Error).message });
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
      <button
        type="button"
        onClick={send}
        disabled={state.kind === "busy"}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-[13px] font-medium text-ink-2 transition hover:border-ink-3 hover:text-ink disabled:opacity-50"
      >
        {state.kind === "busy" ? "Sending…" : "Send test to me"}
      </button>
      {state.msg && (
        <span role="status" className={clsx("min-w-0 text-xs", state.kind === "error" ? "text-bad" : "text-good")}>
          <span aria-hidden>{state.kind === "error" ? "✗ " : "✓ "}</span>
          {state.msg}
        </span>
      )}
    </div>
  );
}
