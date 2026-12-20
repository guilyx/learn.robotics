import Link from "next/link";
import clsx from "clsx";
import { requireAdminPage } from "@/lib/auth/session";
import { getCampaigns } from "@/lib/admin/email";
import { audienceSummary, CAMPAIGN_STATUSES, categoryLabel } from "@/lib/admin/email-meta";
import { fmtDateTime, fmtInt, fmtPct, timeAgo } from "@/lib/admin/format";
import { campaignReach } from "@/lib/email/audience";
import { Accent, Empty, FilterLinks, PageHeader, Pill } from "@/components/admin/ui";
import { CampaignStatusPill } from "@/components/admin/email-ui";

export const metadata = { title: "Campaigns" };

const LABEL: Record<string, string> = { draft: "Drafts", scheduled: "Scheduled", sending: "Sending", sent: "Sent", cancelled: "Cancelled" };

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const status = CAMPAIGN_STATUSES.find((s) => s === sp.status);
  const { rows, byStatus } = await getCampaigns(status);
  const total = Object.values(byStatus).reduce<number>((s, n) => s + (n ?? 0), 0);
  // Drafts and scheduled ones haven't picked their recipients yet: show who'd get it today.
  const estimates = new Map(
    await Promise.all(
      rows.filter((c) => c.status === "draft" || c.status === "scheduled").map(async (c) => [c.id, await campaignReach(c)] as const),
    ),
  );
  const now = Date.now();

  return (
    <>
      <PageHeader
        eyebrow="Email · Campaigns"
        title={
          <>
            Write to <Accent>everyone</Accent>, or a few.
          </>
        }
        actions={
          <Link
            href="/admin/email/campaigns/new"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-signal px-4 text-sm font-semibold text-signal-ink transition hover:brightness-110"
          >
            <span aria-hidden>+</span> New campaign
          </Link>
        }
      >
        One-off emails: new chapters, announcements, a note to people who stalled. Each one respects the learner&apos;s email switches.
      </PageHeader>

      <div className="mb-3">
        <FilterLinks
          label="Status"
          value={status ?? "all"}
          options={[
            { value: "all", label: `All${total ? ` · ${total}` : ""}`, href: "/admin/email/campaigns" },
            ...CAMPAIGN_STATUSES.filter((s) => byStatus[s] || s === status).map((s) => ({
              value: s,
              label: `${LABEL[s]} · ${byStatus[s] ?? 0}`,
              href: `/admin/email/campaigns?status=${s}`,
            })),
          ]}
        />
      </div>

      {rows.length === 0 ? (
        <Empty title={status ? `No ${LABEL[status].toLowerCase()} campaigns` : "No campaigns yet"}>
          {status ? "Try another filter." : "Start one with “New campaign”. Nothing goes out until you send or schedule it."}
        </Empty>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {rows.map((c) => {
            const q = c.queue;
            const sent = q.sent;
            const f = c.funnel;
            const est = estimates.get(c.id);
            const live = c.status === "sending" || c.status === "sent" || c.status === "cancelled";
            const when =
              c.status === "scheduled" && c.scheduledAt
                ? `Goes out ${fmtDateTime(c.scheduledAt)} UTC`
                : c.status === "sent" && c.sentAt
                  ? `Sent ${fmtDateTime(c.sentAt)} UTC`
                  : c.status === "sending"
                    ? `Started ${timeAgo(c.updatedAt, now)}`
                    : c.status === "cancelled"
                      ? `Stopped ${timeAgo(c.updatedAt, now)}`
                      : `Edited ${timeAgo(c.updatedAt, now)}`;
            return (
              <li key={c.id}>
                <Link
                  href={`/admin/email/campaigns/${c.id}`}
                  className="grid gap-x-6 gap-y-2 px-5 py-4 transition hover:bg-surface-2/60 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.3fr)] md:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{c.name}</p>
                    <p className="truncate text-sm text-ink-3">{c.subject || <span className="italic">No subject yet</span>}</p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 md:flex-col md:items-start">
                    <span className="flex items-center gap-1.5">
                      <CampaignStatusPill status={c.status} />
                      {c.category !== "news" && <Pill tone="quiet">{categoryLabel(c.category)}</Pill>}
                    </span>
                    <span className="text-xs text-ink-3">{when}</span>
                  </div>
                  <div className="min-w-0 text-sm">
                    <p className="text-pretty text-ink-2">
                      {(() => {
                        const email = live ? c.recipients : (est?.email ?? 0);
                        const app = live ? c.appRecipients : (est?.app ?? 0);
                        const parts = [
                          c.channels.includes("email") && (
                            <span key="e">
                              <span className="font-mono text-ink tabular-nums">{fmtInt(email)}</span> by email
                            </span>
                          ),
                          c.channels.includes("app") && (
                            <span key="a">
                              <span className="font-mono text-ink tabular-nums">{fmtInt(app)}</span> in the app
                            </span>
                          ),
                        ].filter(Boolean);
                        return (
                          <>
                            {parts.map((p, i) => (
                              <span key={i}>
                                {i > 0 && " · "}
                                {p}
                              </span>
                            ))}
                            {!live && " would get it today"}
                          </>
                        );
                      })()}{" "}
                      <span className="text-ink-3">· {audienceSummary(c.audience)}</span>
                    </p>
                    {live && (
                      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-3">
                        <span>
                          <span className="font-mono text-ink-2 tabular-nums">{fmtInt(sent)}</span> sent
                        </span>
                        {q.queued + q.sending > 0 && (
                          <span>
                            <span className="font-mono text-ink-2 tabular-nums">{fmtInt(q.queued + q.sending)}</span> waiting
                          </span>
                        )}
                        <span className={clsx(q.failed > 0 && "text-bad")}>
                          <span className="font-mono tabular-nums">{fmtInt(q.failed)}</span> failed
                        </span>
                        <span>
                          <span className="font-mono text-ink-2 tabular-nums">{fmtInt(q.skipped)}</span> skipped
                        </span>
                        {f.delivered > 0 && (
                          <>
                            <span>
                              <span className="font-mono text-ink-2 tabular-nums">{fmtPct(f.delivered / Math.max(1, f.emails))}</span> delivered
                            </span>
                            <span>
                              <span className="font-mono text-ink-2 tabular-nums">{fmtPct(f.opened / Math.max(1, f.delivered))}</span> opened
                            </span>
                            <span>
                              <span className="font-mono text-ink-2 tabular-nums">{fmtPct(f.clicked / Math.max(1, f.delivered))}</span> clicked
                            </span>
                          </>
                        )}
                        {f.bounced > 0 && (
                          <span className="text-bad">
                            <span className="font-mono tabular-nums">{fmtInt(f.bounced)}</span> bounced
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
