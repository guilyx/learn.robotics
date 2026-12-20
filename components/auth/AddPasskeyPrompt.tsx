"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogoMark } from "@/components/brand/Logo";
import { addPasskey, passkeyError } from "./passkeys";

/** Shown once after a first email sign-in: make the next sign-in a fingerprint instead of a code. */
export function AddPasskeyPrompt({ next = "/learn", welcome = false }: { next?: string; welcome?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/learn";

  const create = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await addPasskey();
      setDone(true);
      setTimeout(() => router.replace(safeNext), 1200);
    } catch (e) {
      setMessage(passkeyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-5 pt-14 pb-10 text-center sm:pt-20">
      <LogoMark className="mx-auto size-12 text-ink" animated />
      <h1 className="mt-5 text-3xl font-semibold tracking-tight text-balance text-ink sm:text-4xl">
        {welcome ? "You're in. " : ""}
        Skip the code <span className="display text-signal italic">next time</span>
      </h1>
      <p className="mt-3 text-ink-2">
        Add a passkey and you'll sign in with your fingerprint, face or screen lock. Nothing to type, nothing to steal: it never
        leaves your device and only works on learn.robotics.
      </p>

      <div className="card mt-8 p-6 text-left">
        <ul className="space-y-3 text-[15px] text-ink-2">
          <li className="flex gap-3">
            <span className="mt-0.5 text-signal">●</span> Syncs across your devices through your password manager (iCloud, Google, 1Password…).
          </li>
          <li className="flex gap-3">
            <span className="mt-0.5 text-signal">●</span> On a computer without it? Scan a QR code with your phone.
          </li>
          <li className="flex gap-3">
            <span className="mt-0.5 text-signal">●</span> Email codes keep working as a backup.
          </li>
        </ul>
        <button
          onClick={create}
          disabled={busy || done}
          className="mt-6 h-12 w-full rounded-full bg-signal font-semibold text-signal-ink transition hover:brightness-110 disabled:opacity-60"
        >
          {done ? "Passkey added ✓" : busy ? "Follow your device's prompt…" : "Create a passkey"}
        </button>
        {message && <p className="mt-4 rounded-xl bg-bad/[0.08] px-4 py-3 text-sm text-bad">{message}</p>}
      </div>
      <button onClick={() => router.replace(safeNext)} className="mt-5 text-sm text-ink-3 hover:text-ink">
        Not now
      </button>
    </div>
  );
}
