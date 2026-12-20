"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { api, refreshSession } from "@/lib/session-client";
import { C, hexOf } from "@/lib/palette";
import { useTheme } from "@/lib/use-theme";

/**
 * Desktop side of "scan to sign in". Shows a QR code for /auth/qr/<id> and a pairing code,
 * polls until a signed-in phone approves, then this browser is signed in.
 */

type Qr = { id: string; pairCode: string; url: string; expiresAt: string };
type Phase = "loading" | "waiting" | "expired" | "denied" | "done" | "error";

export function QrSignIn({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const theme = useTheme();
  const [qr, setQr] = useState<Qr | null>(null);
  const [svg, setSvg] = useState("");
  const [phase, setPhase] = useState<Phase>("loading");
  const [left, setLeft] = useState(120);
  const [error, setError] = useState("");
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const seq = useRef(0);
  const begun = useRef(false);

  // Each start replaces the previous request (the server keeps only the latest in our cookie),
  // so ignore any response that isn't from the most recent call.
  const start = useCallback(async () => {
    const mine = ++seq.current;
    setPhase("loading");
    try {
      const q = await api<Qr>("/api/auth/qr/start");
      if (mine !== seq.current) return;
      setQr(q);
      setPhase("waiting");
    } catch (e) {
      if (mine !== seq.current) return;
      setError((e as Error).message);
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    if (begun.current) return; // effects run twice in development; start once
    begun.current = true;
    void start();
  }, [start]);

  // Draw the QR in the current theme's ink.
  useEffect(() => {
    if (!qr) return;
    QRCode.toString(qr.url, {
      type: "svg",
      margin: 0,
      errorCorrectionLevel: "M",
      color: { dark: hexOf(C.ink, theme), light: "#00000000" },
    }).then(setSvg);
  }, [qr, theme]);

  // Poll for approval and count down.
  useEffect(() => {
    if (phase !== "waiting" || !qr) return;
    const tick = setInterval(() => {
      const s = Math.max(0, Math.round((new Date(qr.expiresAt).getTime() - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) setPhase("expired");
    }, 500);
    poll.current = setInterval(async () => {
      try {
        const res = await fetch("/api/auth/qr/status", { cache: "no-store", credentials: "same-origin" });
        const { status } = (await res.json()) as { status: string };
        if (status === "signed-in") {
          setPhase("done");
          await refreshSession();
          onDone();
        } else if (status === "denied") setPhase("denied");
        else if (status === "expired") setPhase("expired");
      } catch {
        /* keep polling */
      }
    }, 1500);
    return () => {
      clearInterval(tick);
      if (poll.current) clearInterval(poll.current);
    };
  }, [phase, qr, onDone]);

  return (
    <div className="animate-fade-up text-center">
      <div className="relative mx-auto grid aspect-square w-full max-w-[240px] place-items-center rounded-2xl border border-line bg-surface p-4">
        {phase === "waiting" && svg ? (
          <div className="size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} aria-label="QR code to sign in" role="img" />
        ) : phase === "done" ? (
          <p className="font-medium text-good">Signed in. One moment…</p>
        ) : phase === "expired" || phase === "denied" || phase === "error" ? (
          <div>
            <p className="text-sm text-ink-2">
              {phase === "expired" ? "This code expired." : phase === "denied" ? "The phone said no." : error || "Couldn't start."}
            </p>
            <button onClick={start} className="mt-3 h-10 rounded-full bg-signal px-5 text-sm font-semibold text-signal-ink">
              Make a new code
            </button>
          </div>
        ) : (
          <span className="size-6 animate-spin rounded-full border-2 border-line-strong border-t-signal" />
        )}
      </div>

      {qr && phase === "waiting" && (
        <>
          <p className="mt-5 text-xs font-medium tracking-[0.18em] text-ink-3 uppercase">Pairing code</p>
          <p className="mt-1 font-mono text-3xl font-semibold tracking-widest text-ink">{qr.pairCode}</p>
          <p className="mx-auto mt-3 max-w-xs text-sm text-ink-2">
            Open your phone camera and scan. Check the phone shows this same code, then approve.
          </p>
          <p className="mt-3 font-mono text-xs text-ink-3">
            Expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
          </p>
        </>
      )}

      <button onClick={onBack} className="mt-6 text-sm text-ink-3 hover:text-ink">
        ← Other ways to sign in
      </button>
    </div>
  );
}
