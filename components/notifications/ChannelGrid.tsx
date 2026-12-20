"use client";

import clsx from "clsx";
import { NOTIFY_SETTINGS, type NotifyKey } from "@/lib/notifications/meta";

export type EmailSwitches = Record<NotifyKey, boolean>;
export type AppSwitches = Record<Exclude<NotifyKey, "nudges">, boolean>;

/** A small on/off switch. */
export function MiniSwitch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={clsx("relative h-5 w-9 shrink-0 rounded-full transition disabled:opacity-40", on ? "bg-signal" : "bg-line-strong")}
    >
      <span className={clsx("absolute top-0.5 size-4 rounded-full bg-surface shadow transition-all", on ? "left-[18px]" : "left-0.5")} />
    </button>
  );
}

const COLS = "grid grid-cols-[1fr_3.75rem_3.75rem] items-center gap-x-3 sm:grid-cols-[1fr_5rem_5rem]";
/** For narrow cards (the plan page's side panel). */
const TIGHT = "grid grid-cols-[1fr_3rem_3rem] items-center gap-x-2";

/** A few rows of "this thing: by email? in the app?", with the column labels on top. */
export function ChannelRows({
  rows,
}: {
  rows: { label: string; sub: string; email: boolean; app: boolean; onEmail: (v: boolean) => void; onApp: (v: boolean) => void; disabled?: boolean }[];
}) {
  return (
    <div role="table">
      <div role="row" className={clsx(TIGHT, "pb-1 text-[11px] font-semibold tracking-[0.12em] text-ink-3 uppercase")}>
        <span role="columnheader" className="sr-only">
          What
        </span>
        <span role="columnheader" className="col-start-2 text-center">
          Email
        </span>
        <span role="columnheader" className="text-center">
          In app
        </span>
      </div>
      <div className="divide-y divide-line">
        {rows.map((r) => (
          <div role="row" key={r.label} className={clsx(TIGHT, "py-3", r.disabled && "opacity-50")}>
            <span role="rowheader">
              <span className="block text-[15px] font-medium text-ink">{r.label}</span>
              <span className="block text-sm text-ink-3">{r.sub}</span>
            </span>
            <span role="cell" className="flex justify-center">
              <MiniSwitch on={r.email} onChange={r.onEmail} disabled={r.disabled} label={`${r.label} by email`} />
            </span>
            <span role="cell" className="flex justify-center">
              <MiniSwitch on={r.app} onChange={r.onApp} disabled={r.disabled} label={`${r.label} in the app`} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Every kind of message by every channel, in one grid:
 *
 *                       Email   In the app
 *   Study reminders      ●         ●
 *   Come-back nudges     ●         –      (email only: the bell can't reach you while you're away)
 *   Sign-in & security  always   always
 */
export function ChannelGrid({
  email,
  app,
  onEmail,
  onApp,
}: {
  email: EmailSwitches;
  app: AppSwitches;
  onEmail: (key: NotifyKey, v: boolean) => void;
  onApp: (key: keyof AppSwitches, v: boolean) => void;
}) {
  const cols = COLS;
  return (
    <div role="table" aria-label="Notification settings">
      <div role="row" className={clsx(cols, "border-b border-line pb-2 text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase")}>
        <span role="columnheader">What</span>
        <span role="columnheader" className="text-center">
          Email
        </span>
        <span role="columnheader" className="text-center">
          In app
        </span>
      </div>
      <div className="divide-y divide-line">
        {NOTIFY_SETTINGS.map((s) => (
          <div role="row" key={s.key} className={clsx(cols, "py-3.5")}>
            <span role="rowheader">
              <span className="block text-[15px] font-medium text-ink">{s.label}</span>
              <span className="block text-sm text-ink-3">{s.sub}</span>
            </span>
            <span role="cell" className="flex justify-center">
              <MiniSwitch on={email[s.key]} onChange={(v) => onEmail(s.key, v)} label={`${s.label} by email`} />
            </span>
            <span role="cell" className="flex justify-center">
              {s.app ? (
                <MiniSwitch on={app[s.key as keyof AppSwitches]} onChange={(v) => onApp(s.key as keyof AppSwitches, v)} label={`${s.label} in the app`} />
              ) : (
                <span className="text-ink-3" title="Email only: it's for when you're away from the site">
                  –
                </span>
              )}
            </span>
          </div>
        ))}
        <div role="row" className={clsx(cols, "py-3.5")}>
          <span role="rowheader">
            <span className="block text-[15px] font-medium text-ink">Sign-in & security</span>
            <span className="block text-sm text-ink-3">Sign-in codes and new-device alerts. Always on.</span>
          </span>
          <span role="cell" className="text-center text-xs font-medium text-ink-3">
            Always
          </span>
          <span role="cell" className="text-center text-xs font-medium text-ink-3">
            Always
          </span>
        </div>
      </div>
    </div>
  );
}
