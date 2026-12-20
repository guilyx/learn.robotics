"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/session-client";
import { confirmWithPasskey, passkeyError } from "./passkeys";

/** Phone side of "scan to sign in": check the pairing code, then approve with a passkey. */
export function ApproveQr({
  id,
  pairCode,
  desktopAgent,
  hasPasskey,
}: {
  id: string;
  pairCode: string;
  desktopAgent: string | null;
  hasPasskey: boolean;
}) {
  const [phase, setPhase] = useState<"ask" | "busy" | "approved" | "denied">("ask");
  const [message, setMessage] = useState<string | null>(null);

  const decide = async (decision: "approve" | "deny") => {
    setPhase("busy");
    setMessage(null);
    try {
      const assertion = decision === "approve" && hasPasskey ? await confirmWithPasskey() : undefined;
      await api("/api/auth/qr/decide", { id, decision, assertion });
      setPhase(decision === "approve" ? "approved" : "denied");
    } catch (e) {
      const m = e instanceof Error && !("name" in e && (e.name === "NotAllowedError" || e.name === "AbortError")) ? e.message : passkeyError(e);
      setMessage(m);
      setPhase("ask");
    }
  };

  if (phase === "approved")
    return (
      <div className="text-center animate-fade-up">
        <p className="text-5xl">✓</p>
        <h2 className="mt-3 text-2xl font-semibold text-ink">Approved</h2>
        <p className="mt-2 text-ink-2">The other device is signing in now. You can close this page.</p>
        <Link href="/learn" className="mt-6 inline-block text-sm text-ink-3 hover:text-ink">
          Back to learning →
        </Link>
      </div>
    );
  if (phase === "denied")
    return (
      <div className="text-center animate-fade-up">
        <h2 className="text-2xl font-semibold text-ink">Not signed in</h2>
        <p className="mt-2 text-ink-2">Nothing happened on the other device.</p>
      </div>
    );

  return (
    <div className="text-center">
      <p className="text-sm text-ink-2">Sign in on</p>
      <p className="mt-1 text-xl font-semibold text-ink">{desktopAgent ?? "another device"}?</p>
      <div className="mx-auto mt-6 max-w-xs rounded-2xl border border-line bg-surface-2 px-5 py-4">
        <p className="text-xs font-medium tracking-[0.18em] text-ink-3 uppercase">Check the code matches</p>
        <p className="mt-1 font-mono text-4xl font-semibold tracking-widest text-ink">{pairCode}</p>
      </div>
      <p className="mx-auto mt-4 max-w-xs text-sm text-ink-3">
        Only approve if you started this yourself and the other screen shows the same code.
      </p>
      <div className="mt-6 flex flex-col gap-2.5">
        <button
          onClick={() => decide("approve")}
          disabled={phase === "busy"}
          className="h-12 rounded-full bg-signal font-semibold text-signal-ink transition hover:brightness-110 disabled:opacity-60"
        >
          {phase === "busy" ? "Confirming…" : hasPasskey ? "Approve with passkey" : "Approve"}
        </button>
        <button
          onClick={() => decide("deny")}
          disabled={phase === "busy"}
          className="h-12 rounded-full border border-line-strong font-medium text-ink-2 transition hover:text-ink disabled:opacity-60"
        >
          Not me
        </button>
      </div>
      {message && <p className="mt-4 rounded-xl bg-bad/[0.08] px-4 py-3 text-sm text-bad">{message}</p>}
    </div>
  );
}
