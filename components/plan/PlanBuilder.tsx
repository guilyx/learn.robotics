"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { useLevel, useProgress, useHydrated } from "@/lib/progress";
import { useSession, api } from "@/lib/session-client";
import { ChannelRows } from "@/components/notifications/ChannelGrid";
import {
  DAY_LONG,
  DAY_NAMES,
  DEFAULT_RHYTHM,
  MINUTE_OPTIONS,
  buildPlan,
  byWeek,
  localParts,
  shortDate,
  weekdayOf,
  addDays,
  type Rhythm,
  type Session,
} from "@/lib/plan";

const RHYTHM_KEY = "learnrobotics:rhythm";
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mon … Sun

const fmtDuration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim());

/** Weeks × weekdays grid of the whole course: one glance at the road ahead. */
function CourseCalendar({ sessions, today }: { sessions: Session[]; today: string }) {
  const [hover, setHover] = useState<Session | null>(null);
  if (!sessions.length) return null;
  // Start the grid on the Monday of this week.
  const back = (weekdayOf(today) + 6) % 7;
  const start = addDays(today, -back);
  const last = sessions[sessions.length - 1].date;
  const byDate = new Map(sessions.map((s) => [s.date, s]));
  const weeks: string[][] = [];
  for (let d = start; d <= last; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  const maxMin = Math.max(...sessions.map((s) => s.minutes));

  return (
    <div className="card p-5 sm:p-6">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium text-ink">The whole course, week by week</p>
        <p className="text-xs text-ink-3">{weeks.filter((w) => w.some((d) => byDate.has(d))).length} weeks of study</p>
      </div>
      <div className="mt-4 grid grid-cols-[auto_repeat(7,1fr)] gap-1 text-[10px] text-ink-3">
        <span />
        {WEEK_ORDER.map((d) => (
          <span key={d} className="pb-1 text-center font-medium">
            {DAY_NAMES[d][0]}
          </span>
        ))}
        {weeks.map((w, wi) => (
          <div key={w[0]} className="contents">
            <span className="pr-2 text-right font-mono leading-[18px]">{wi === 0 || w[0].endsWith("-01") || Number(w[0].slice(8)) <= 7 ? shortDate(w[0]).split(" ").slice(1).join(" ") : ""}</span>
            {w.map((d) => {
              const s = byDate.get(d);
              const isToday = d === today;
              const project = s?.lessons.some((l) => l.kind === "project");
              return (
                <button
                  key={d}
                  type="button"
                  onMouseEnter={() => s && setHover(s)}
                  onFocus={() => s && setHover(s)}
                  onClick={() => s && setHover(s)}
                  aria-label={s ? `${shortDate(d)}: ${s.lessons.map((l) => l.title).join(", ")}` : shortDate(d)}
                  className={clsx(
                    "relative h-[18px] rounded-[5px] transition",
                    s ? "cursor-pointer hover:ring-2 hover:ring-signal/40" : "bg-surface-2",
                    isToday && "ring-2 ring-ink",
                    d < today && !s && "opacity-40",
                  )}
                  style={s ? { background: `color-mix(in oklab, var(--color-signal) ${Math.round(35 + 65 * (s.minutes / maxMin))}%, var(--color-surface))` } : undefined}
                >
                  {project && <span className="absolute inset-0 grid place-items-center text-[9px] leading-none text-signal-ink">★</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-4 min-h-12 rounded-xl bg-surface-2 px-4 py-3 text-sm">
        {hover ? (
          <>
            <span className="font-medium text-ink">{shortDate(hover.date)}</span>
            <span className="text-ink-3"> · {hover.minutes} min · </span>
            <span className="text-ink-2">{hover.lessons.map((l) => (l.kind === "project" ? `★ ${l.title}` : l.title)).join(", ")}</span>
          </>
        ) : (
          <span className="text-ink-3">Tap a day to see what&apos;s on it. ★ marks a project.</span>
        )}
      </div>
    </div>
  );
}

export function PlanBuilder() {
  const hydrated = useHydrated();
  const p = useProgress();
  const { level } = useLevel();
  const { status, user } = useSession();
  const [rhythm, setRhythm] = useState<Rhythm>(DEFAULT_RHYTHM);
  const [reminders, setReminders] = useState(true);
  const [weekly, setWeekly] = useState(true);
  const [appReminders, setAppReminders] = useState(true);
  const [appWeekly, setAppWeekly] = useState(true);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [tz, setTz] = useState("UTC");

  // Load: the account's plan when signed in, otherwise this device's.
  useEffect(() => {
    setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    try {
      const local = localStorage.getItem(RHYTHM_KEY);
      if (local) setRhythm({ ...DEFAULT_RHYTHM, ...JSON.parse(local) });
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    if (status !== "signed-in") return;
    api<{ plan: (Rhythm & { startedAt: number }) | null; reminders: boolean; weekly: boolean; appReminders: boolean; appWeekly: boolean }>("/api/plan", undefined, "GET")
      .then((r) => {
        const sw = { reminders: r.reminders, weekly: r.weekly, appReminders: r.appReminders, appWeekly: r.appWeekly };
        setReminders(sw.reminders);
        setWeekly(sw.weekly);
        setAppReminders(sw.appReminders);
        setAppWeekly(sw.appWeekly);
        if (r.plan) {
          const next = { days: r.plan.days, minutes: r.plan.minutes, reminderTime: r.plan.reminderTime };
          setRhythm(next);
          setSaved(JSON.stringify({ ...next, ...sw }));
        }
      })
      .catch(() => {});
  }, [status]);

  const update = (patch: Partial<Rhythm>) =>
    setRhythm((r) => {
      const next = { ...r, ...patch };
      try {
        localStorage.setItem(RHYTHM_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

  const today = hydrated ? localParts(tz).date : "2026-01-01";
  const plan = useMemo(() => buildPlan({ rhythm, completed: p.completed, level, today }), [rhythm, p.completed, level, today]);
  const weeks = byWeek(plan.sessions);
  // The schedule and the four switches: anything changed since the last save?
  const current = JSON.stringify({ ...rhythm, reminders, weekly, appReminders, appWeekly });
  const dirty = saved !== current;
  const signedIn = status === "signed-in";

  const save = async (andEmail = false) => {
    setBusy(andEmail ? "email" : "save");
    setNote(null);
    try {
      await api("/api/plan", { ...rhythm, timezone: tz, reminders, weekly, appReminders, appWeekly }, "PUT");
      setSaved(current);
      if (andEmail) {
        await api("/api/plan/email");
        setNote({ ok: true, text: `Sent to ${user?.email}.` });
      } else setNote({ ok: true, text: "Plan saved." });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      {/* ── rhythm ── */}
      <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <div className="card p-6">
          <p className="text-sm font-medium text-ink">Which days?</p>
          <div className="mt-3 grid grid-cols-7 gap-1.5">
            {WEEK_ORDER.map((d) => {
              const on = rhythm.days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  title={DAY_LONG[d]}
                  onClick={() => update({ days: on ? rhythm.days.filter((x) => x !== d) : [...rhythm.days, d] })}
                  className={clsx(
                    "h-11 rounded-xl text-sm font-semibold transition",
                    on ? "bg-signal text-signal-ink" : "border border-line-strong text-ink-3 hover:text-ink",
                  )}
                >
                  {DAY_NAMES[d].slice(0, 2)}
                </button>
              );
            })}
          </div>

          <p className="mt-6 text-sm font-medium text-ink">How long each time?</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {MINUTE_OPTIONS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={rhythm.minutes === m}
                onClick={() => update({ minutes: m })}
                className={clsx(
                  "h-10 rounded-full px-4 text-sm font-medium transition",
                  rhythm.minutes === m ? "bg-ink text-bg" : "border border-line-strong text-ink-2 hover:text-ink",
                )}
              >
                {m} min
              </button>
            ))}
          </div>

          <label className="mt-6 block">
            <span className="text-sm font-medium text-ink">Remind me at</span>
            <input
              type="time"
              value={rhythm.reminderTime ?? ""}
              onChange={(e) => update({ reminderTime: e.target.value || null })}
              className="mt-2 h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 font-mono text-ink outline-none focus:border-signal"
            />
            <span className="mt-1.5 block text-xs text-ink-3">Your time zone: {tz}</span>
          </label>

          <div className="mt-5 border-t border-line pt-3">
            <ChannelRows
              rows={[
                {
                  label: "Remind me",
                  sub: "On study days, at that time. Skipped if you've already studied that day.",
                  email: reminders && !!rhythm.reminderTime,
                  app: appReminders && !!rhythm.reminderTime,
                  onEmail: setReminders,
                  onApp: setAppReminders,
                  disabled: !signedIn || !rhythm.reminderTime,
                },
                {
                  label: "“Your week” on Mondays",
                  sub: "What's on this week, picked up from wherever you are.",
                  email: weekly,
                  app: appWeekly,
                  onEmail: setWeekly,
                  onApp: setAppWeekly,
                  disabled: !signedIn,
                },
              ]}
            />
          </div>

          {signedIn ? (
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                onClick={() => save(false)}
                disabled={!!busy || !rhythm.days.length}
                className="h-11 flex-1 rounded-full bg-signal px-5 text-sm font-semibold text-signal-ink transition hover:brightness-110 disabled:opacity-50"
              >
                {busy === "save" ? "Saving…" : dirty ? "Save plan" : "Saved ✓"}
              </button>
              <button
                onClick={() => save(true)}
                disabled={!!busy || !rhythm.days.length}
                className="h-11 rounded-full border border-line-strong px-4 text-sm font-medium text-ink transition hover:border-ink-3 disabled:opacity-50"
              >
                {busy === "email" ? "Sending…" : "Email me this plan"}
              </button>
            </div>
          ) : status === "signed-out" ? (
            <Link
              href="/signin?next=/plan"
              className="mt-5 flex h-11 items-center justify-center rounded-full bg-signal text-sm font-semibold text-signal-ink transition hover:brightness-110"
            >
              Sign in to save it and get reminders
            </Link>
          ) : null}
          {note && (
            <p role="status" className={clsx("mt-3 rounded-xl px-4 py-2.5 text-sm", note.ok ? "bg-good/10 text-good" : "bg-bad/10 text-bad")}>
              {note.text}
            </p>
          )}
        </div>
      </div>

      {/* ── the plan ── */}
      <div className={clsx("space-y-6 transition-opacity", !hydrated && "opacity-0")}>
        {!rhythm.days.length ? (
          <div className="card p-8 text-center text-ink-2">Pick at least one day and your plan appears here.</div>
        ) : !plan.sessions.length ? (
          <div className="card p-8 text-center text-ink-2">You&apos;ve finished everything. There&apos;s nothing left to plan. Well done.</div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="card p-5 sm:col-span-1">
                <p className="text-xs font-medium tracking-wide text-ink-3 uppercase">You&apos;ll finish</p>
                <p className="display mt-1 text-3xl text-signal italic">{plan.finishDate ? shortDate(plan.finishDate) : "—"}</p>
              </div>
              <div className="card p-5">
                <p className="text-xs font-medium tracking-wide text-ink-3 uppercase">Left to do</p>
                <p className="mt-1 text-2xl font-semibold text-ink">
                  {plan.remainingLessons} <span className="text-base font-normal text-ink-3">lessons</span>
                </p>
                <p className="text-xs text-ink-3">{fmtDuration(plan.remainingMinutes)} in total</p>
              </div>
              <div className="card p-5">
                <p className="text-xs font-medium tracking-wide text-ink-3 uppercase">Sessions</p>
                <p className="mt-1 text-2xl font-semibold text-ink">
                  {plan.sessions.length} <span className="text-base font-normal text-ink-3">× ~{rhythm.minutes} min</span>
                </p>
                <p className="text-xs text-ink-3">{weeks.length} weeks</p>
              </div>
            </div>

            <CourseCalendar sessions={plan.sessions} today={today} />

            <div className="card divide-y divide-line">
              {weeks.slice(0, 2).map((w, wi) => (
                <div key={w.week} className="p-5 sm:p-6">
                  <p className="text-xs font-semibold tracking-[0.16em] text-ink-3 uppercase">{wi === 0 ? "This week" : "Next week"}</p>
                  <ol className="mt-3 space-y-3">
                    {w.sessions.map((s) => (
                      <li key={s.date} className="flex gap-4">
                        <span className={clsx("w-20 shrink-0 pt-0.5 text-sm", s.date === today ? "font-semibold text-signal" : "text-ink-2")}>
                          {s.date === today ? "Today" : shortDate(s.date)}
                        </span>
                        <span className="min-w-0 flex-1 space-y-1.5">
                          {s.lessons.map((l) => (
                            <Link key={l.id} href={l.href} className="group flex items-baseline gap-2 text-[15px]">
                              <span className={clsx("truncate", l.kind === "project" ? "font-medium text-signal" : "text-ink group-hover:text-signal")}>
                                {l.kind === "project" ? "★ " : ""}
                                {l.title}
                              </span>
                              <span className="shrink-0 font-mono text-xs text-ink-3">{l.minutes}m</span>
                            </Link>
                          ))}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
