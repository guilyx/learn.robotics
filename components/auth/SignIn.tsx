"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { api, refreshSession, type ClientUser } from "@/lib/session-client";
import { LogoMark } from "@/components/brand/Logo";
import { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill, passkeyError, signInWithPasskey } from "./passkeys";
import { QrSignIn } from "./QrSignIn";

type Step = "start" | "code" | "qr";

const KeyIcon = () => (
  <svg viewBox="0 0 20 20" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="10" r="3.5" />
    <path d="M10.5 10H17M14.5 10v2.5M17 10v2" />
  </svg>
);

export function SignIn({ next = "/learn", error }: { next?: string; error?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("start");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(error === "link" ? "That sign-in link has expired or was already used. Ask for a new code." : null);
  const [webauthn, setWebauthn] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/learn";

  const done = (user: ClientUser | null) => {
    if (user && user.passkeys === 0 && browserSupportsWebAuthn()) router.replace(`/signin/passkey?next=${encodeURIComponent(safeNext)}`);
    else router.replace(safeNext);
    router.refresh();
  };

  // Passkey autofill: if the browser supports it, picking a passkey in the email field signs you in.
  useEffect(() => {
    setWebauthn(browserSupportsWebAuthn());
    let cancelled = false;
    browserSupportsWebAuthnAutofill().then((ok) => {
      if (!ok || cancelled) return;
      signInWithPasskey({ autofill: true })
        .then((s) => !cancelled && done(s.user))
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const passkey = async () => {
    setBusy("passkey");
    setMessage(null);
    try {
      const s = await signInWithPasskey();
      done(s.user);
    } catch (e) {
      setMessage(passkeyError(e));
    } finally {
      setBusy(null);
    }
  };

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy("email");
    setMessage(null);
    try {
      await api("/api/auth/email/start", { email });
      setStep("code");
      setCode("");
      setTimeout(() => codeInput.current?.focus(), 50);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const verify = async (e?: FormEvent, value = code) => {
    e?.preventDefault();
    if (value.replace(/\D/g, "").length !== 6) return;
    setBusy("verify");
    setMessage(null);
    try {
      await api("/api/auth/email/verify", { email, code: value });
      const s = await refreshSession();
      done(s.user);
    } catch (err) {
      setMessage((err as Error).message);
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-5 pt-14 pb-10 sm:pt-20">
      <div className="mb-8 flex flex-col items-center text-center">
        <LogoMark className="size-12 text-ink" animated />
        <h1 className="mt-5 text-3xl font-semibold tracking-tight text-balance text-ink sm:text-4xl">
          {step === "qr" ? (
            <>
              Sign in with your <span className="display text-signal italic">phone</span>
            </>
          ) : (
            <>
              Keep your <span className="display text-signal italic">progress</span>
            </>
          )}
        </h1>
        <p className="mt-2 text-ink-2">
          {step === "qr" ? "Scan the code with a phone that's signed in to learn.robotics." : "Sign in or create an account. No passwords."}
        </p>
      </div>

      <div className="card p-6 sm:p-7">
        {step === "start" && (
          <div className="animate-fade-up">
            {webauthn && (
              <>
                <button
                  onClick={passkey}
                  disabled={!!busy}
                  className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-signal font-semibold text-signal-ink transition hover:brightness-110 disabled:opacity-60"
                >
                  <KeyIcon />
                  {busy === "passkey" ? "Waiting for your passkey…" : "Sign in with a passkey"}
                </button>
                <div className="my-6 flex items-center gap-3 text-xs text-ink-3">
                  <span className="h-px flex-1 bg-line" /> or use your email <span className="h-px flex-1 bg-line" />
                </div>
              </>
            )}
            <form onSubmit={sendCode}>
              <label htmlFor="email" className="text-sm font-medium text-ink-2">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="username webauthn"
                inputMode="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-[16px] text-ink outline-none transition placeholder:text-ink-3 focus:border-signal focus:ring-4 focus:ring-signal/15"
              />
              <button
                type="submit"
                disabled={!!busy}
                className={clsx(
                  "mt-3 h-12 w-full rounded-full font-semibold transition disabled:opacity-60",
                  webauthn ? "border border-line-strong text-ink hover:border-ink-3" : "bg-signal text-signal-ink hover:brightness-110",
                )}
              >
                {busy === "email" ? "Sending…" : "Email me a code"}
              </button>
            </form>
          </div>
        )}

        {step === "code" && (
          <form onSubmit={verify} className="animate-fade-up">
            <p className="text-[15px] text-ink-2">
              We sent a 6-digit code to <span className="font-medium text-ink">{email}</span>. It works for 10 minutes.
            </p>
            <input
              ref={codeInput}
              aria-label="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              value={code}
              onChange={(e) => {
                const v = e.target.value.replace(/[^\d]/g, "").slice(0, 6);
                setCode(v);
                if (v.length === 6) void verify(undefined, v);
              }}
              placeholder="000000"
              className="mt-4 h-16 w-full rounded-xl border border-line-strong bg-surface text-center font-mono text-3xl tracking-[0.5em] text-ink outline-none transition placeholder:text-line-strong focus:border-signal focus:ring-4 focus:ring-signal/15"
            />
            <button
              type="submit"
              disabled={!!busy || code.length !== 6}
              className="mt-3 h-12 w-full rounded-full bg-signal font-semibold text-signal-ink transition hover:brightness-110 disabled:opacity-50"
            >
              {busy === "verify" ? "Checking…" : "Sign in"}
            </button>
            <div className="mt-4 flex justify-between text-sm">
              <button type="button" onClick={() => setStep("start")} className="text-ink-3 hover:text-ink">
                ← Different email
              </button>
              <button type="button" onClick={() => sendCode()} disabled={!!busy} className="text-ink-3 hover:text-ink">
                Send a new code
              </button>
            </div>
          </form>
        )}

        {step === "qr" && <QrSignIn onDone={() => done(null)} onBack={() => setStep("start")} />}

        {message && (
          <p role="alert" className="mt-4 rounded-xl bg-bad/[0.08] px-4 py-3 text-sm text-bad animate-fade-up">
            {message}
          </p>
        )}
      </div>

      {step !== "qr" && (
        <button
          onClick={() => {
            setMessage(null);
            setStep("qr");
          }}
          className="group mx-auto mt-6 flex items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm text-ink-2 transition hover:bg-surface"
        >
          <span className="grid size-9 place-items-center rounded-xl border border-line-strong text-ink">
            <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.7}>
              <rect x="3" y="3" width="5" height="5" rx="1" />
              <rect x="12" y="3" width="5" height="5" rx="1" />
              <rect x="3" y="12" width="5" height="5" rx="1" />
              <path d="M12 12h2v2M17 12v5h-5" strokeLinecap="round" />
            </svg>
          </span>
          <span>
            <span className="block font-medium text-ink">Signed in on your phone?</span>
            Scan a code to sign in here, no typing.
          </span>
        </button>
      )}
    </div>
  );
}
