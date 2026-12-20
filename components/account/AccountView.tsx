"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { LEVELS, LEVEL_ORDER, type Level } from "@/content/curriculum";
import { api, refreshSession, signOut } from "@/lib/session-client";
import { progress } from "@/lib/progress";
import { LevelIcon } from "@/components/brand/LevelIcon";
import { addPasskey, browserSupportsWebAuthn, passkeyError } from "@/components/auth/passkeys";
import { ChannelGrid } from "@/components/notifications/ChannelGrid";

export interface AccountData {
  email: string;
  name: string | null;
  level: Level | null;
  role: string;
  createdAt: string;
  emailPrefs: { progress: boolean; nudges: boolean; news: boolean; reminders: boolean; plan: boolean };
  appPrefs: { progress: boolean; news: boolean; reminders: boolean; plan: boolean };
  completed: number;
  total: number;
  passkeys: { id: string; name: string; createdAt: string; lastUsedAt: string | null; backedUp: boolean }[];
  sessions: { id: string; device: string; method: string; lastSeenAt: string; current: boolean }[];
}

const date = (s: string | null) =>
  s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "never";
const ago = (s: string) => {
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  return date(s);
};

function Section({ id, title, hint, children, danger }: { id?: string; title: string; hint?: ReactNode; children: ReactNode; danger?: boolean }) {
  return (
    <section id={id} className={clsx("card scroll-mt-24 p-6 sm:p-7", danger && "border-bad/30")}>
      <h2 className={clsx("text-lg font-semibold tracking-tight", danger ? "text-bad" : "text-ink")}>{title}</h2>
      {hint && <p className="mt-1 text-sm text-ink-3">{hint}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function AccountView({ data }: { data: AccountData }) {
  const router = useRouter();
  const [name, setName] = useState(data.name ?? "");
  const [level, setLevel] = useState<Level | null>(data.level);
  const [prefs, setPrefs] = useState(data.emailPrefs);
  const [appPrefs, setAppPrefs] = useState(data.appPrefs);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [confirm, setConfirm] = useState("");
  // WebAuthn support can only be known in the browser; check after mount so SSR and hydration agree.
  const [canPasskey, setCanPasskey] = useState(false);
  useEffect(() => setCanPasskey(browserSupportsWebAuthn()), []);

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    setNote(null);
    try {
      await fn();
      if (ok) setNote({ ok: true, text: ok });
      router.refresh();
    } catch (e) {
      const m = e instanceof Error ? e.message : passkeyError(e);
      if (m) setNote({ ok: false, text: m });
    } finally {
      setBusy(null);
    }
  };

  const pct = Math.round((data.completed / data.total) * 100);

  return (
    <div className="space-y-4">
      {note && (
        <p
          role="status"
          className={clsx("sticky top-20 z-10 rounded-xl px-4 py-3 text-sm animate-fade-up", note.ok ? "bg-good/10 text-good" : "bg-bad/10 text-bad")}
        >
          {note.text}
        </p>
      )}

      <Section title="Profile" hint={`Member since ${date(data.createdAt)} · ${data.completed} of ${data.total} lessons done (${pct}%)`}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm text-ink-2">Email</span>
            <input value={data.email} readOnly className="mt-1.5 h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-ink-2" />
          </label>
          <label className="block">
            <span className="text-sm text-ink-2">Name (optional)</span>
            <div className="mt-1.5 flex gap-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                placeholder="What should we call you?"
                className="h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-ink outline-none focus:border-signal"
              />
              <button
                onClick={() => act("name", () => api("/api/account", { name }, "PATCH").then(refreshSession), "Saved.")}
                disabled={busy === "name" || name === (data.name ?? "")}
                className="h-11 rounded-xl border border-line-strong px-4 text-sm font-medium text-ink disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </label>
        </div>
        <p className="mt-6 text-sm text-ink-2">Lesson depth</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {LEVEL_ORDER.map((l) => (
            <button
              key={l}
              onClick={() => {
                setLevel(l);
                progress.setLevel(l);
                void act("level", () => api("/api/account", { level: l }, "PATCH"));
              }}
              className={clsx(
                "flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition",
                level === l ? "border-signal bg-signal/[0.06]" : "border-line hover:border-line-strong",
              )}
            >
              <span style={{ color: LEVELS[l].color }}>
                <LevelIcon level={l} className="size-4" />
              </span>
              <span>
                <span className="block text-sm font-medium text-ink">{LEVELS[l].label}</span>
                <span className="block text-xs text-ink-3">{LEVELS[l].tagline}</span>
              </span>
            </button>
          ))}
        </div>
      </Section>

      <Section
        title="Passkeys"
        hint="Sign in with your fingerprint, face or screen lock. Passkeys sync through your password manager and can't be phished."
      >
        {data.passkeys.length === 0 ? (
          <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm text-ink-2">No passkeys yet. You sign in with email codes for now.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {data.passkeys.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-signal/10 text-signal">
                  <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round">
                    <circle cx="7" cy="10" r="3.5" />
                    <path d="M10.5 10H17M14.5 10v2.5M17 10v2" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  {renaming === p.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setRenaming(null);
                        void act(`rename-${p.id}`, () => api(`/api/account/passkeys/${encodeURIComponent(p.id)}`, { name: newName }, "PATCH"));
                      }}
                      className="flex gap-2"
                    >
                      <input
                        autoFocus
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        maxLength={60}
                        className="h-9 w-full rounded-lg border border-line-strong bg-surface px-2.5 text-sm text-ink outline-none focus:border-signal"
                      />
                      <button className="h-9 rounded-lg bg-ink px-3 text-xs font-semibold text-bg">Save</button>
                    </form>
                  ) : (
                    <>
                      <p className="truncate font-medium text-ink">{p.name}</p>
                      <p className="text-xs text-ink-3">
                        Added {date(p.createdAt)} · last used {p.lastUsedAt ? ago(p.lastUsedAt) : "never"}
                        {p.backedUp ? " · synced" : " · this device only"}
                      </p>
                    </>
                  )}
                </div>
                {renaming !== p.id && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => {
                        setRenaming(p.id);
                        setNewName(p.name);
                      }}
                      className="rounded-lg px-2.5 py-1.5 text-xs text-ink-3 hover:bg-surface-2 hover:text-ink"
                    >
                      Rename
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(`Remove "${p.name}"? You can still sign in with email codes.`))
                          void act(`del-${p.id}`, () => api(`/api/account/passkeys/${encodeURIComponent(p.id)}`, undefined, "DELETE"), "Passkey removed.");
                      }}
                      className="rounded-lg px-2.5 py-1.5 text-xs text-ink-3 hover:bg-bad/10 hover:text-bad"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <button
          onClick={() => act("add", () => addPasskey(), "Passkey added.")}
          disabled={busy === "add" || !canPasskey}
          className="mt-4 flex h-11 items-center gap-2 rounded-full bg-signal px-5 text-sm font-semibold text-signal-ink transition hover:brightness-110 disabled:opacity-50"
        >
          + {busy === "add" ? "Follow your device's prompt…" : "Add a passkey"}
        </button>
        <div className="mt-5 rounded-xl border border-dashed border-line-strong px-4 py-3.5 text-sm text-ink-2">
          <span className="font-medium text-ink">Signing in on a computer?</span> Choose <em>Signed in on your phone?</em> on the
          sign-in page and scan the code with this phone. You'll confirm with your passkey here.
        </div>
      </Section>

      <Section id="devices" title="Where you're signed in" hint="Sign out anything you don't recognise.">
        <ul className="divide-y divide-line rounded-xl border border-line">
          {data.sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">
                  {s.device}
                  {s.current && <span className="ml-2 rounded-full bg-good/10 px-2 py-0.5 text-[11px] font-semibold text-good">This device</span>}
                </p>
                <p className="text-xs text-ink-3">
                  Signed in with {s.method === "qr" ? "a QR code" : s.method === "passkey" ? "a passkey" : "an email code"} · active {ago(s.lastSeenAt)}
                </p>
              </div>
              {!s.current && (
                <button
                  onClick={() => act(`s-${s.id}`, () => api(`/api/account/sessions/${s.id}`, undefined, "DELETE"), "Signed out that device.")}
                  className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs text-ink-3 hover:bg-surface-2 hover:text-ink"
                >
                  Sign out
                </button>
              )}
            </li>
          ))}
        </ul>
        {data.sessions.length > 1 && (
          <button
            onClick={() => act("others", () => api("/api/account/sessions/others"), "Signed out everywhere else.")}
            className="mt-4 h-10 rounded-full border border-line-strong px-4 text-sm font-medium text-ink-2 hover:text-ink"
          >
            Sign out everywhere else
          </button>
        )}
      </Section>

      <Section
        id="notifications"
        title="Notifications"
        hint={
          <>
            Choose how each kind reaches you: by email, in the app (the bell at the top), or both. Set your study days and reminder time on{" "}
            <a href="/plan" className="text-signal underline underline-offset-2">
              your plan
            </a>
            .
          </>
        }
      >
        <ChannelGrid
          email={prefs}
          app={appPrefs}
          onEmail={(key, v) => {
            setPrefs({ ...prefs, [key]: v });
            void act(`p-${key}`, () => api("/api/account", { emailPrefs: { [key]: v } }, "PATCH"));
          }}
          onApp={(key, v) => {
            setAppPrefs({ ...appPrefs, [key]: v });
            void act(`a-${key}`, () => api("/api/account", { appPrefs: { [key]: v } }, "PATCH"));
          }}
        />
      </Section>

      <Section title="Your data" hint="Download everything we store about you, any time.">
        <a
          href="/api/account/export"
          className="inline-flex h-10 items-center rounded-full border border-line-strong px-4 text-sm font-medium text-ink hover:border-ink-3"
        >
          Download my data (JSON)
        </a>
        <button
          onClick={async () => {
            await signOut();
            router.replace("/");
            router.refresh();
          }}
          className="ml-2 inline-flex h-10 items-center rounded-full px-4 text-sm font-medium text-ink-2 hover:text-ink"
        >
          Sign out
        </button>
      </Section>

      <Section title="Delete account" danger hint="Removes your account, passkeys, sessions, synced progress, saved code and notifications. This can't be undone.">
        <label className="block text-sm text-ink-2">
          Type <span className="font-mono text-ink">{data.email}</span> to confirm
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-ink outline-none focus:border-bad"
          />
        </label>
        <button
          disabled={confirm.trim().toLowerCase() !== data.email || busy === "delete"}
          onClick={() =>
            act("delete", async () => {
              await api("/api/account", { confirm }, "DELETE");
              await refreshSession();
              router.replace("/");
            })
          }
          className="mt-3 h-11 rounded-full bg-bad px-5 text-sm font-semibold text-bg transition disabled:opacity-40"
        >
          Delete my account
        </button>
      </Section>
    </div>
  );
}
