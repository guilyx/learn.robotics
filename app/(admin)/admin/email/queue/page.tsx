import Link from "next/link";
import clsx from "clsx";
import { requireAdminPage } from "@/lib/auth/session";
import { env } from "@/lib/server/env";
import { getBacklog, getLastTick, getQueue, QUEUE_PAGE_SIZE } from "@/lib/admin/email";
import { CATEGORIES, categoryLabel, QUEUE_STATUSES, QUEUE_TEMPLATES, type QueueStatus } from "@/lib/admin/email-meta";
import { templateInfo } from "@/lib/admin/email-samples";
import { fmtDateTime, fmtInt, timeAgo } from "@/lib/admin/format";
import { Accent, Empty, FilterLinks, PageHeader, Pagination, td, th } from "@/components/admin/ui";
import { QueueStatusPill } from "@/components/admin/email-ui";
import { AdminAction } from "@/components/admin/AdminAction";
import { RunScheduler } from "@/components/admin/RunScheduler";

export const metadata = { title: "Email queue" };

const STATUS_LABEL: Record<QueueStatus, string> = {
  queued: "Upcoming",
  sending: "In flight",
  failed: "Failed",
  skipped: "Skipped",
  sent: "Sent",
  cancelled: "Cancelled",
};
const ORDER: QueueStatus[] = ["queued", "sending", "failed", "skipped", "sent", "cancelled"];

function until(d: Date, now: number) {
  const s = (d.getTime() - now) / 1000;
  if (s <= 60) return "due now";
  if (s < 3600) return `in ${Math.round(s / 60)} min`;
  if (s < 86400) return `in ${Math.round(s / 3600)} h`;
  return `in ${Math.round(s / 86400)} d`;
}

type SP = {
  status?: string;
  category?: string;
  template?: string;
  campaign?: string;
  page?: string;
};

export default async function QueuePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const status = QUEUE_STATUSES.find((s) => s === sp.status);
  const category = CATEGORIES.find((c) => c === sp.category);
  const template = QUEUE_TEMPLATES.find((t) => t === sp.template);
  const campaign = sp.campaign && /^[\w-]{1,64}$/.test(sp.campaign) ? sp.campaign : undefined;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const [q, backlog, last] = await Promise.all([getQueue({ status, category, template, campaign, page }), getBacklog(), getLastTick()]);
  const pages = Math.max(1, Math.ceil(q.total / QUEUE_PAGE_SIZE));
  const now = Date.now();

  const href = (p: { status?: string | null; category?: string | null; template?: string | null; campaign?: string | null; page?: number }) => {
    const s = new URLSearchParams();
    const pick = <K extends keyof typeof p>(k: K, cur: string | undefined) => (p[k] === undefined ? cur : (p[k] as string | null));
    const st = pick("status", status);
    const ca = pick("category", category);
    const te = pick("template", template);
    const cm = pick("campaign", campaign);
    if (st) s.set("status", st);
    if (ca) s.set("category", ca);
    if (te) s.set("template", te);
    if (cm) s.set("campaign", cm);
    if (p.page && p.page > 1) s.set("page", String(p.page));
    const str = s.toString();
    return `/admin/email/queue${str ? `?${str}` : ""}`;
  };

  const tiles: {
    label: string;
    value: number;
    sub: string;
    to: string;
    bad?: boolean;
  }[] = [
    {
      label: "Due now",
      value: backlog.dueNow,
      sub: "goes on the next run",
      to: href({ status: "queued", page: 1 }),
    },
    {
      label: "Later",
      value: backlog.later,
      sub: backlog.nextAt ? `next ${until(backlog.nextAt, now)}` : "nothing scheduled",
      to: href({ status: "queued", page: 1 }),
    },
    {
      label: "In flight",
      value: backlog.counts.sending,
      sub: "being sent",
      to: href({ status: "sending", page: 1 }),
    },
    {
      label: "Failed",
      value: backlog.counts.failed,
      sub: "gave up after 5 tries",
      to: href({ status: "failed", page: 1 }),
      bad: backlog.counts.failed > 0,
    },
    {
      label: "Skipped",
      value: backlog.counts.skipped,
      sub: "opted out or suppressed",
      to: href({ status: "skipped", page: 1 }),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Email · Queue"
        title={
          <>
            The <Accent>outbox</Accent>.
          </>
        }
        actions={<RunScheduler />}
      >
        Reminders, weekly plans, digests, nudges and campaigns wait here until they&apos;re due. The scheduler last ran{" "}
        <span className="text-ink">{last ? `${timeAgo(last.at, now)} (${fmtDateTime(last.at)} UTC)` : "never"}</span>
        {env.tickOnTraffic ? ", and runs at most once a minute while people use the site." : ". Running on traffic is off, so it relies on the cron."}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map((t, i) => (
          <Link
            key={t.label}
            href={t.to}
            className={clsx("card block px-5 py-4 transition hover:border-line-strong", i === tiles.length - 1 && "col-span-2 md:col-span-1")}
          >
            <p className="text-[13px] text-ink-3">{t.label}</p>
            <p className={clsx("mt-1.5 text-3xl font-semibold tracking-tight tabular-nums", t.bad ? "text-bad" : "text-ink")}>{fmtInt(t.value)}</p>
            <p className="mt-1 truncate text-xs text-ink-3">{t.sub}</p>
          </Link>
        ))}
      </div>

      <div className="mt-8 mb-3 flex flex-col gap-2">
        <FilterLinks
          label="Status"
          value={status ?? "all"}
          options={[
            {
              value: "all",
              label: "All",
              href: href({ status: null, page: 1 }),
            },
            ...ORDER.map((s) => ({
              value: s,
              label: STATUS_LABEL[s],
              href: href({ status: s, page: 1 }),
            })),
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <FilterLinks
            label="Category"
            value={category ?? "all"}
            options={[
              {
                value: "all",
                label: "Any category",
                href: href({ category: null, page: 1 }),
              },
              ...CATEGORIES.map((c) => ({
                value: c,
                label: categoryLabel(c),
                href: href({ category: c, page: 1 }),
              })),
            ]}
          />
          <FilterLinks
            label="Template"
            value={template ?? "all"}
            options={[
              {
                value: "all",
                label: "Any template",
                href: href({ template: null, page: 1 }),
              },
              ...QUEUE_TEMPLATES.map((t) => ({
                value: t,
                label: templateInfo(t).label,
                href: href({ template: t, page: 1 }),
              })),
            ]}
          />
        </div>
        {campaign && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
            Campaign:
            <Link href={`/admin/email/campaigns/${campaign}`} className="font-medium text-ink hover:text-signal">
              {q.campaign?.name ?? "deleted campaign"}
            </Link>
            <Link
              href={href({ campaign: null, page: 1 })}
              className="rounded-full border border-line-strong px-2 py-0.5 text-xs text-ink-3 hover:text-ink"
              aria-label="Clear campaign filter"
            >
              ✕ clear
            </Link>
          </p>
        )}
      </div>

      {q.rows.length === 0 ? (
        <Empty title="Nothing here">
          {status || category || template || campaign
            ? "Nothing matches these filters."
            : "The queue is empty. The scheduler adds reminders, plans and digests as they come due."}
        </Empty>
      ) : (
        <>
          {/* phones: one stacked row per email */}
          <ul className="card divide-y divide-line overflow-hidden md:hidden">
            {q.rows.map((r) => {
              const retrying = r.status === "queued" && r.attempts > 0 && Boolean(r.lastError);
              return (
                <li key={r.id} className="px-4 py-3 text-sm">
                  <div className="flex items-center gap-2">
                    <QueueStatusPill status={r.status} retrying={retrying} />
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{templateInfo(r.template).label}</span>
                    <span className="shrink-0 text-xs text-ink-3">{r.status === "queued" ? until(r.sendAt, now) : timeAgo(r.updatedAt, now)}</span>
                  </div>
                  <p className="mt-1.5 truncate text-ink-2">
                    {r.userId ? (
                      <Link href={`/admin/learners/${encodeURIComponent(r.userId)}`} className="hover:text-signal">
                        {r.to}
                      </Link>
                    ) : (
                      r.to
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-3">
                    {r.campaignId ? (r.campaignName ?? "deleted campaign") : categoryLabel(r.category)} ·{" "}
                    {fmtDateTime(r.status === "queued" ? r.sendAt : r.updatedAt)} UTC
                    {r.attempts > 0 && ` · ${r.attempts} ${r.attempts === 1 ? "try" : "tries"}`}
                  </p>
                  {r.lastError && (
                    <p className={clsx("mt-1 text-xs break-words", r.status === "failed" || retrying ? "text-bad" : "text-ink-3")}>
                      {retrying && "Last try: "}
                      {r.lastError}
                    </p>
                  )}
                  {(r.status === "failed" || r.status === "skipped" || r.status === "cancelled" || r.status === "queued") && (
                    <div className="mt-2">
                      {r.status === "queued" ? (
                        <AdminAction
                          url={`/api/admin/queue/${r.id}/cancel`}
                          label="Cancel"
                          busyLabel="…"
                          size="xs"
                          tone="danger"
                          confirm="Cancel it?"
                          confirmLabel="Yes"
                        />
                      ) : (
                        <AdminAction url={`/api/admin/queue/${r.id}/retry`} label="Retry" busyLabel="…" size="xs" done="Queued again" />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="card hidden overflow-x-auto md:block">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>Status</th>
                  <th className={th}>Email</th>
                  <th className={th}>To</th>
                  <th className={th}>When (UTC)</th>
                  <th className={clsx(th, "text-right")}>Tries</th>
                  <th className={th}>Details</th>
                  <th className={clsx(th, "text-right")}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {q.rows.map((r) => {
                  const retrying = r.status === "queued" && r.attempts > 0 && Boolean(r.lastError);
                  return (
                    <tr key={r.id} className="align-top">
                      <td className={td}>
                        <QueueStatusPill status={r.status} retrying={retrying} />
                      </td>
                      <td className={clsx(td, "max-w-64")}>
                        <span className="block truncate text-ink">{templateInfo(r.template).label}</span>
                        <span className="block truncate text-xs text-ink-3">
                          {r.campaignId ? (
                            <Link href={`/admin/email/campaigns/${r.campaignId}`} className="hover:text-ink">
                              {r.campaignName ?? "deleted campaign"}
                            </Link>
                          ) : (
                            categoryLabel(r.category)
                          )}
                        </span>
                      </td>
                      <td className={clsx(td, "max-w-56")}>
                        {r.userId ? (
                          <Link href={`/admin/learners/${encodeURIComponent(r.userId)}`} className="block truncate text-ink-2 hover:text-signal">
                            {r.to}
                          </Link>
                        ) : (
                          <span className="block truncate text-ink-2">{r.to}</span>
                        )}
                      </td>
                      <td className={clsx(td, "whitespace-nowrap")}>
                        {r.status === "queued" ? (
                          <>
                            <span className="block text-ink-2">{fmtDateTime(r.sendAt)}</span>
                            <span className="block text-xs text-ink-3">{until(r.sendAt, now)}</span>
                          </>
                        ) : (
                          <>
                            <span className="block text-ink-2">{fmtDateTime(r.updatedAt)}</span>
                            <span className="block text-xs text-ink-3">{timeAgo(r.updatedAt, now)}</span>
                          </>
                        )}
                      </td>
                      <td className={clsx(td, "text-right font-mono text-ink-2 tabular-nums")}>{r.attempts}</td>
                      <td className={clsx(td, "max-w-80")}>
                        {r.lastError ? (
                          <span className={clsx("block text-xs break-words", r.status === "failed" || retrying ? "text-bad" : "text-ink-3")}>
                            {retrying && "Last try: "}
                            {r.lastError}
                          </span>
                        ) : (
                          <span className="text-ink-3">—</span>
                        )}
                      </td>
                      <td className={clsx(td, "text-right whitespace-nowrap")}>
                        {(r.status === "failed" || r.status === "skipped" || r.status === "cancelled") && (
                          <AdminAction url={`/api/admin/queue/${r.id}/retry`} label="Retry" busyLabel="…" size="xs" done="Queued again" />
                        )}
                        {r.status === "queued" && (
                          <AdminAction
                            url={`/api/admin/queue/${r.id}/cancel`}
                            label="Cancel"
                            busyLabel="…"
                            size="xs"
                            tone="danger"
                            confirm="Cancel it?"
                            confirmLabel="Yes"
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Pagination page={page} pages={pages} total={q.total} noun={q.total === 1 ? "email" : "emails"} href={(p) => href({ page: p })} />
    </>
  );
}
