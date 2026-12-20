import clsx from "clsx";
import { requireAdminPage } from "@/lib/auth/session";
import { databaseKind } from "@/lib/db";
import { env } from "@/lib/server/env";
import Link from "next/link";
import { getEnvChecks, getSystem, type EnvCheck } from "@/lib/admin/queries";
import { getBacklog, getLastTick } from "@/lib/admin/email";
import { fmtDateTime, fmtInt, timeAgo } from "@/lib/admin/format";
import { Accent, Card, PageHeader, Pill, SectionTitle, td, th } from "@/components/admin/ui";
import { RunScheduler } from "@/components/admin/RunScheduler";

export const metadata = { title: "System" };

export default async function SystemPage() {
  await requireAdminPage();
  const checks = getEnvChecks();
  const [sys, backlog, last] = await Promise.all([getSystem(), getBacklog(), getLastTick()]);
  const now = Date.now();
  // Traffic runs it at most once a minute; the daily Vercel cron is the floor. Older than a day means nothing is running it.
  const stale = !last || now - last.at.getTime() > 26 * 60 * 60 * 1000;
  const missing = checks.filter((c) => !c.ok && c.need === "required").length;
  const m = sys.migrations;

  return (
    <>
      <PageHeader eyebrow="System" title={<>Under the <Accent>hood</Accent>.</>}>
        Configuration and database health. Only whether a variable is set is shown here, never its value.
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Fact label="Database" value={databaseKind() === "postgres" ? "Postgres" : "PGlite"} sub={databaseKind() === "postgres" ? undefined : "embedded, local only"} />
        <Fact label="Email transport" value={env.emailTransport === "resend" ? "Resend" : env.emailTransport === "file" ? "File (tests)" : "Log only"} />
        <Fact
          className="col-span-2 md:col-span-1"
          label="Runtime"
          value={`Node ${process.version.replace(/^v/, "")}`}
          sub={[process.env.VERCEL_ENV ? `Vercel · ${process.env.VERCEL_ENV}` : "not on Vercel", process.env.NODE_ENV].filter(Boolean).join(" · ")}
        />
      </div>

      <SectionTitle
        right={
          missing > 0 ? (
            <Pill tone="bad">
              <span aria-hidden>✗</span> {missing} needed for production
            </Pill>
          ) : (
            <Pill tone="good">
              <span aria-hidden>✓</span> ready for production
            </Pill>
          )
        }
      >
        Environment
      </SectionTitle>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-line">
            <tr>
              <th className={th}>Variable</th>
              <th className={th}>State</th>
              <th className={clsx(th, "hidden md:table-cell")}>What it&apos;s for</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {checks.map((c) => (
              <tr key={c.key}>
                <td className={clsx(td, "whitespace-nowrap")}>
                  <span className="font-mono text-[13px] text-ink">{c.key}</span>
                  <span className="mt-0.5 block text-xs text-ink-3">{c.need}</span>
                </td>
                <td className={td}>
                  <EnvState c={c} />
                  <span className="mt-1.5 block text-xs text-ink-3 md:hidden">{c.purpose}</span>
                </td>
                <td className={clsx(td, "hidden text-ink-3 md:table-cell")}>{c.purpose}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SectionTitle
        right={
          <Link href="/admin/email/queue" className="text-xs font-medium text-ink-3 transition hover:text-ink">
            Queue →
          </Link>
        }
      >
        Email scheduler
      </SectionTitle>
      <Card bodyClassName="px-5 py-5">
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_repeat(4,minmax(0,1fr))]">
          <div className="min-w-0 sm:col-span-2 lg:col-span-1">
            <p className="text-[13px] text-ink-3">Last run</p>
            <p className="mt-1 text-lg font-semibold tracking-tight text-ink">{last ? timeAgo(last.at, now) : "never"}</p>
            <p className="mt-0.5 text-xs text-ink-3">
              {last ? `${fmtDateTime(last.at)} UTC` : "No run recorded yet."}{" "}
              {stale && (
                <span className="text-bad">
                  <span aria-hidden>✗ </span>Nothing has run it in the last day.
                </span>
              )}
            </p>
          </div>
          <Backlog label="Due now" value={backlog.dueNow} />
          <Backlog label="Later" value={backlog.later} sub={backlog.nextAt ? `next ${fmtDateTime(backlog.nextAt)}` : undefined} />
          <Backlog label="In flight" value={backlog.counts.sending} />
          <Backlog label="Failed" value={backlog.counts.failed} bad={backlog.counts.failed > 0} />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="max-w-xl text-xs leading-relaxed text-ink-3">
            “Last run” is when the scheduler last took its lease: page loads (when EMAIL_TICK_ON_TRAFFIC is on) and the button here. Runs from /api/cron/tick
            aren&apos;t recorded yet.
          </p>
          <RunScheduler />
        </div>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Card title="Tables" subtitle="Row counts, right now" bodyClassName="px-0 pt-2 pb-2">
          <ul className="grid border-t border-line sm:grid-cols-2">
            {sys.counts.map((t, i) => (
              <li
                key={t.name}
                className={clsx(
                  "flex items-baseline justify-between gap-4 border-line px-5 py-2.5 text-sm",
                  i > 0 && "border-t",
                  i === 1 && "sm:border-t-0",
                  i % 2 === 1 && "sm:border-l",
                )}
              >
                <span className="font-mono text-[13px] text-ink-2">{t.name}</span>
                <span className="font-mono text-ink tabular-nums">{fmtInt(t.rows)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Migrations" subtitle="drizzle/ in the repo vs. the database">
          {!m.readable ? (
            <p className="text-sm text-ink-3">Couldn&apos;t read the migrations table.</p>
          ) : (
            <dl className="space-y-3 text-sm">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-3">Applied</dt>
                <dd className="font-mono text-ink tabular-nums">
                  {m.applied} <span className="text-ink-3">of {m.inRepo}</span>
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-3">Latest</dt>
                <dd className="truncate font-mono text-[13px] text-ink">{m.latestTag ?? "—"}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-3">Generated</dt>
                <dd className="text-ink-2">{fmtDateTime(m.latestAt)}</dd>
              </div>
              <div className="pt-1">
                {m.pending.length === 0 ? (
                  <Pill tone="good">
                    <span aria-hidden>✓</span> up to date
                  </Pill>
                ) : (
                  <>
                    <Pill tone="bad">
                      <span aria-hidden>✗</span> {m.pending.length} pending
                    </Pill>
                    <p className="mt-2 font-mono text-xs text-ink-3">{m.pending.join(", ")}</p>
                    <p className="mt-1 text-xs text-ink-3">Run npm run db:migrate (Vercel runs it on deploy).</p>
                  </>
                )}
              </div>
            </dl>
          )}
        </Card>
      </div>
    </>
  );
}

function Backlog({ label, value, sub, bad }: { label: string; value: number; sub?: string; bad?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className={clsx("mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums", bad ? "text-bad" : "text-ink")}>{fmtInt(value)}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

function Fact({ label, value, sub, className }: { label: string; value: string; sub?: string; className?: string }) {
  return (
    <div className={clsx("card px-5 py-4", className)}>
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className="mt-1 text-lg font-semibold tracking-tight text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

function EnvState({ c }: { c: EnvCheck }) {
  const tone = c.ok ? "good" : c.need === "optional" ? "quiet" : c.need === "recommended" ? "neutral" : "bad";
  return (
    <span className="flex flex-col items-start gap-1">
      <Pill tone={tone}>
        <span aria-hidden>{c.ok ? "✓" : c.need === "optional" ? "–" : "✗"}</span> {c.pill}
      </Pill>
      <span className="text-xs text-ink-3">{c.state}</span>
    </span>
  );
}
