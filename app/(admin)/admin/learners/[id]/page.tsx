import Link from "next/link";
import { notFound } from "next/navigation";
import clsx from "clsx";
import type { ReactNode } from "react";
import { requireAdminPage } from "@/lib/auth/session";
import { getLearner } from "@/lib/admin/queries";
import { getLearnerQueue } from "@/lib/admin/email";
import { categoryLabel } from "@/lib/admin/email-meta";
import { fmtDate, fmtDateTime, timeAgo } from "@/lib/admin/format";
import { prefsOf } from "@/lib/db/schema";
import { DAY_NAMES, localParts } from "@/lib/plan";
import { ALL_LESSONS, CHAPTERS } from "@/content/curriculum";
import { Card, EmailStatus, LevelTag, Pill, RoleTag, Stat } from "@/components/admin/ui";
import { DeliveryNote, QueueStatusPill } from "@/components/admin/email-ui";
import { AdminAction } from "@/components/admin/AdminAction";
import { ProgressGrid } from "@/components/admin/ProgressGrid";
import { templateInfo } from "@/lib/admin/email-samples";

export const metadata = { title: "Learner" };

const lessonTitle = (id: string) => ALL_LESSONS.find((l) => l.id === id)?.lesson.title ?? id;
const METHOD: Record<string, string> = { email: "Email code", passkey: "Passkey", qr: "QR code" };
const PREF_LABEL = { progress: "progress", nudges: "nudges", news: "news", reminders: "reminders", plan: "plan" } as const;
/** Mon-first week, the way people read it. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export default async function LearnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { session: current } = await requireAdminPage();
  const { id } = await params;
  let key = id;
  try {
    key = decodeURIComponent(id);
  } catch {
    /* malformed escape: use it as is */
  }
  const [data, queue] = await Promise.all([getLearner(key), getLearnerQueue(key)]);
  if (!data) notFound();
  const { user } = data;
  const now = Date.now();
  const activeSessions = data.sessions.filter((s) => s.expiresAt.getTime() > now);
  const chaptersDone = CHAPTERS.filter((ch) => ch.lessons.every((l) => data.completed.has(`${ch.slug}/${l.slug}`))).length;
  const prefs = prefsOf(user.emailPrefs);
  const plan = user.studyPlan;
  const local = user.timezone ? localParts(user.timezone) : null;
  const queueRows = [...queue.upcoming, ...queue.recent];

  return (
    <>
      <Link href="/admin/learners" className="text-sm text-ink-3 transition hover:text-ink">
        ← All learners
      </Link>
      <div className="mt-3 mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">Learner</p>
          <h1 className="mt-2 truncate text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{user.email}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-3">
            {user.name && <span className="text-ink-2">{user.name}</span>}
            <LevelTag level={user.level} />
            {user.role === "admin" && <RoleTag role={user.role} />}
            <span>joined {fmtDate(user.createdAt)}</span>
          </p>
        </div>
      </div>

      {user.emailSuppressedAt && (
        <div role="note" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-bad/40 bg-bad/6 px-5 py-3.5">
          <p className="min-w-0 flex-1 basis-80 text-sm text-ink-2">
            <span className="font-medium text-bad">
              <span aria-hidden>✗ </span>Email suppressed
            </span>{" "}
            since {fmtDateTime(user.emailSuppressedAt)} UTC: {user.emailSuppressedReason ?? "bounce"}. Only sign-in codes and account mail reach them.
          </p>
          <AdminAction
            url={`/api/admin/learners/${encodeURIComponent(user.id)}/unsuppress`}
            label="Unsuppress"
            busyLabel="Lifting…"
            confirm="Send them optional email again? If it still bounces, it's suppressed again."
            confirmLabel="Unsuppress"
            done="Lifted."
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Completed" value={<>{data.completed.size}<span className="text-lg text-ink-3">/{ALL_LESSONS.length}</span></>} sub="lessons & projects" />
        <Stat label="Chapters finished" value={chaptersDone} sub={`of ${CHAPTERS.length}`} />
        <Stat label="Passkeys" value={data.passkeys.length} sub={data.passkeys.length ? "can sign in without codes" : "signs in with email codes"} />
        <Stat label="Last seen" value={<span className="text-2xl">{timeAgo(user.lastSeenAt, now)}</span>} sub={`${activeSessions.length} active session${activeSessions.length === 1 ? "" : "s"}`} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Card title="Profile">
          <dl className="space-y-2.5 text-sm">
            <Row k="Email verified">{user.emailVerifiedAt ? fmtDate(user.emailVerifiedAt) : <span className="text-ink-3">no</span>}</Row>
            <Row k="Last seen">{fmtDateTime(user.lastSeenAt)}</Row>
            <Row k="Where they are">
              {data.last ? (
                <span>
                  {lessonTitle(data.last.id)} <span className="text-ink-3">· step {data.last.step + 1}</span>
                </span>
              ) : (
                <span className="text-ink-3">—</span>
              )}
            </Row>
            <Row k="Theme">{user.theme ?? <span className="text-ink-3">system</span>}</Row>
            <Row k="Time zone">{user.timezone ?? <span className="text-ink-3">unknown (UTC)</span>}</Row>
            <Row k="Emails">
              <span className="flex flex-wrap gap-1.5">
                {(Object.keys(PREF_LABEL) as (keyof typeof PREF_LABEL)[]).map((k) => (
                  <Pill key={k} tone={prefs[k] ? "neutral" : "quiet"}>
                    <span aria-hidden>{prefs[k] ? "✓" : "✗"}</span> {PREF_LABEL[k]}
                  </Pill>
                ))}
              </span>
            </Row>
            <Row k="Last nudge">{user.lastNudgeAt ? fmtDate(user.lastNudgeAt) : <span className="text-ink-3">never</span>}</Row>
            <Row k="User id">
              <span className="font-mono text-xs break-all text-ink-3">{user.id}</span>
            </Row>
          </dl>
        </Card>
        <Card title="Progress" subtitle="Every lesson in the course, by chapter">
          <ProgressGrid completed={data.completed} reached={data.reached} />
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Card title="Study plan" subtitle="Their rhythm, set on the plan page">
          {!plan ? (
            <p className="text-sm text-ink-3">No plan yet. They get the weekly digest instead of “your week”, and no study reminders.</p>
          ) : (
            <>
              <ol className="flex gap-1.5" aria-label="Study days">
                {WEEK.map((d) => {
                  const on = plan.days.includes(d);
                  return (
                    <li
                      key={d}
                      className={clsx(
                        "grid h-10 min-w-0 flex-1 place-items-center rounded-xl text-xs font-medium",
                        on ? "bg-signal/12 text-signal" : "bg-surface-2 text-ink-3",
                        local && local.weekday === d && "ring-1 ring-ink-3",
                      )}
                      aria-label={`${DAY_NAMES[d]}: ${on ? "study day" : "rest"}${local && local.weekday === d ? " (today for them)" : ""}`}
                    >
                      {DAY_NAMES[d]}
                    </li>
                  );
                })}
              </ol>
              <dl className="mt-4 space-y-2.5 text-sm">
                <Row k="Per session">{plan.minutes} min</Row>
                <Row k="Reminder">
                  {plan.reminderTime ? (
                    <>
                      {plan.reminderTime} <span className="text-ink-3">their time</span>
                      {!prefs.reminders && <span className="text-ink-3"> · switched off</span>}
                    </>
                  ) : (
                    <span className="text-ink-3">none</span>
                  )}
                </Row>
                <Row k="Time zone">
                  {user.timezone ?? <span className="text-ink-3">unknown, so UTC</span>}
                  {local && (
                    <span className="text-ink-3">
                      {" "}
                      · {DAY_NAMES[local.weekday]} {String(Math.floor(local.minutes / 60)).padStart(2, "0")}:{String(local.minutes % 60).padStart(2, "0")} there now
                    </span>
                  )}
                </Row>
                <Row k="Weekly plan">{prefs.plan ? "Monday mornings" : <span className="text-ink-3">switched off</span>}</Row>
                <Row k="Since">{fmtDate(new Date(plan.startedAt))}</Row>
              </dl>
            </>
          )}
        </Card>

        <Card
          title="Email queue"
          subtitle="Waiting first, then the latest 20 that left the queue"
          bodyClassName="px-0 pt-2 pb-2"
          right={
            <Link href="/admin/email/queue" className="text-xs font-medium whitespace-nowrap text-ink-3 transition hover:text-ink">
              Queue →
            </Link>
          }
        >
          {queueRows.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-3">Nothing queued for them yet.</p>
          ) : (
            <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto border-t border-line">
              {queueRows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
                  <QueueStatusPill status={r.status} retrying={r.status === "queued" && r.attempts > 0 && Boolean(r.lastError)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ink">
                      {templateInfo(r.template).label}
                      {r.campaignName && <span className="text-ink-3"> · {r.campaignName}</span>}
                    </span>
                    <span className="block text-xs text-ink-3">
                      {categoryLabel(r.category)} · {r.status === "queued" ? `due ${fmtDateTime(r.sendAt)}` : fmtDateTime(r.updatedAt)}
                      {r.lastError && <span className={clsx("block break-words", r.status === "failed" ? "text-bad" : "text-ink-3")}>{r.lastError}</span>}
                    </span>
                  </span>
                  {(r.status === "failed" || r.status === "skipped" || r.status === "cancelled") && (
                    <AdminAction url={`/api/admin/queue/${r.id}/retry`} label="Retry" busyLabel="…" size="xs" done="Queued" />
                  )}
                  {r.status === "queued" && (
                    <AdminAction url={`/api/admin/queue/${r.id}/cancel`} label="Cancel" busyLabel="…" size="xs" tone="danger" confirm="Cancel it?" confirmLabel="Yes" />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Sessions" subtitle="Signed-in devices, most recent first" bodyClassName="px-0 pt-2 pb-2">
          {data.sessions.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-3">No sessions.</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {data.sessions.map((s) => {
                const expired = s.expiresAt.getTime() <= now;
                return (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
                    <span className={clsx("min-w-0 font-medium", expired ? "text-ink-3" : "text-ink")}>{s.userAgent ?? "Unknown device"}</span>
                    <Pill tone="quiet">{METHOD[s.method] ?? s.method}</Pill>
                    {s.id === current.id && <Pill tone="signal">you</Pill>}
                    {expired && <Pill tone="quiet">expired</Pill>}
                    <span className="w-full text-xs text-ink-3">
                      Signed in {fmtDate(s.createdAt)} · seen {timeAgo(s.lastSeenAt, now)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Passkeys" subtitle="Ways to sign in without a code" bodyClassName="px-0 pt-2 pb-2">
          {data.passkeys.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-3">No passkeys yet.</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {data.passkeys.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
                  <span className="min-w-0 font-medium text-ink">{p.name}</span>
                  <Pill tone="quiet">
                    {p.deviceType === "multiDevice" ? "synced" : p.deviceType === "singleDevice" ? (p.backedUp ? "device, backed up" : "this device only") : "unknown"}
                  </Pill>
                  <span className="w-full text-xs text-ink-3">
                    Added {fmtDate(p.createdAt)} · last used {timeAgo(p.lastUsedAt, now)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Recent activity" subtitle="Last 40 lesson events while signed in" bodyClassName="px-0 pt-2 pb-2">
          {data.events.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-3">No lesson activity while signed in.</p>
          ) : (
            <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto border-t border-line">
              {data.events.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-5 py-2 text-sm">
                  <span className={clsx("size-2 shrink-0 rounded-full", e.kind === "lesson_complete" ? "bg-signal" : "bg-ink/20")} aria-hidden />
                  <span className="flex min-w-0 flex-1 gap-1">
                    <span className="truncate text-ink">{lessonTitle(e.lessonId)}</span>
                    <span className="shrink-0 text-ink-3">· {e.kind === "lesson_complete" ? "completed" : `step ${e.step + 1}`}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-ink-3">{fmtDateTime(e.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Emails" subtitle="Everything we sent to this address" bodyClassName="px-0 pt-2 pb-2">
          {data.emails.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-3">No emails.</p>
          ) : (
            <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto border-t border-line">
              {data.emails.map((m) => (
                <li key={m.id} className="flex items-start gap-3 px-5 py-2.5 text-sm">
                  <EmailStatus status={m.status} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ink">{m.subject}</span>
                    <span className="block text-xs text-ink-3">
                      {templateInfo(m.template).label} · {fmtDateTime(m.createdAt)}
                      <DeliveryNote m={m} />
                      {m.error && <span className="block break-words text-bad">{m.error}</span>}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
      <dt className="text-ink-3">{k}</dt>
      <dd className="min-w-0 text-ink-2">{children}</dd>
    </div>
  );
}
