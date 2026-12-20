import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireAdminPage } from "@/lib/auth/session";
import { env } from "@/lib/server/env";
import { emailOrigin } from "@/lib/email/origin";
import { getCampaign, renderCampaign } from "@/lib/admin/email";
import { audienceSummary, CATEGORY_INFO, EDITABLE } from "@/lib/admin/email-meta";
import { fmtDateTime, fmtInt, fmtPct } from "@/lib/admin/format";
import type { EmailCategory } from "@/lib/db/schema";
import { C, mix } from "@/lib/palette";
import { Card, PageHeader, SegmentBar, Stat } from "@/components/admin/ui";
import { CampaignStatusPill, Figure, FunnelBars, Reasons } from "@/components/admin/email-ui";
import { CampaignComposer } from "@/components/admin/CampaignComposer";
import { EmailPreview } from "@/components/admin/EmailPreview";
import { AdminAction } from "@/components/admin/AdminAction";
import { RunScheduler } from "@/components/admin/RunScheduler";

export const metadata = { title: "Campaign" };

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireAdminPage();
  const { id } = await params;
  const d = await getCampaign(id);
  if (!d) notFound();
  const c = d.campaign;

  const back = (
    <Link href="/admin/email/campaigns" className="text-sm text-ink-3 transition hover:text-ink">
      ← Campaigns
    </Link>
  );

  /* ───────────── still editable: the composer ───────────── */
  if (EDITABLE.includes(c.status)) {
    return (
      <>
        {back}
        <div className="mt-3">
          <PageHeader
            eyebrow={`Email · ${c.status === "scheduled" ? "Scheduled campaign" : "Draft"}`}
            title={c.name}
            actions={<CampaignStatusPill status={c.status} />}
          >
            {c.status === "scheduled"
              ? "It goes out on its own. You can still edit it, reschedule it or send it now."
              : "Only you can see a draft. Send it, schedule it, or leave it for later."}
          </PageHeader>
        </div>
        <CampaignComposer
          adminEmail={user.email}
          initial={{
            id: c.id,
            name: c.name,
            subject: c.subject,
            preheader: c.preheader,
            body: c.body,
            category: c.category as EmailCategory,
            channels: c.channels,
            audience: c.audience,
            status: c.status as "draft" | "scheduled",
            scheduledAt: c.scheduledAt?.toISOString() ?? null,
            updatedAt: c.updatedAt.toISOString(),
          }}
        />
      </>
    );
  }

  /* ───────────── sending / sent / cancelled: the numbers ───────────── */
  const q = d.queue;
  const f = d.funnel;
  const waiting = q.queued + q.sending;
  const email = renderCampaign(c, user, await emailOrigin());
  const tracking = Boolean(env.resendWebhookSecret);
  const pct = (n: number, of: number) => (of > 0 ? fmtPct(n / of, n / of < 0.1 && n > 0 ? 1 : 0) : "—");

  return (
    <>
      {back}
      <div className="mt-3">
        <PageHeader
          eyebrow="Email · Campaign"
          title={c.name}
          actions={
            <>
              <CampaignStatusPill status={c.status} />
              {c.status === "sending" && waiting > 0 && (
                <AdminAction
                  url={`/api/admin/campaigns/${c.id}/cancel`}
                  label="Stop sending"
                  tone="danger"
                  confirm={`Cancel the ${fmtInt(q.queued)} still waiting?`}
                  confirmLabel="Stop"
                  busyLabel="Stopping…"
                  done="Stopped."
                />
              )}
            </>
          }
        >
          <span className="text-ink">{c.subject}</span>
          <span className="text-ink-3">
            {" "}
            · {CATEGORY_INFO[c.category as EmailCategory]?.label ?? c.category} · {audienceSummary(c.audience)}
          </span>
        </PageHeader>
      </div>

      {c.status === "sending" && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-signal/30 bg-signal/6 px-5 py-3.5">
          <p className="text-sm text-ink-2">
            <span className="font-medium text-ink">{fmtInt(waiting)} still waiting.</span> The scheduler sends them on its next runs, or run it now.
          </p>
          <RunScheduler />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Recipients" value={fmtInt(c.recipients)} sub="matched when it launched" />
        <Stat label="Sent" value={fmtInt(q.sent)} meter={c.recipients ? q.sent / c.recipients : 0} sub={`${pct(q.sent, c.recipients)} of recipients`} />
        <Stat label="Failed" value={<span className={q.failed ? "text-bad" : undefined}>{fmtInt(q.failed)}</span>} sub="after 5 tries" />
        <Stat label="Skipped" value={fmtInt(q.skipped)} sub="opted out or suppressed in between" />
      </div>

      {(c.channels.includes("app") || d.app.shown > 0) && (
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="In the app" value={fmtInt(d.app.shown)} sub="notices in learners' bells" />
          <Stat
            label="Opened in the app"
            value={fmtInt(d.app.read)}
            meter={d.app.shown ? d.app.read / d.app.shown : 0}
            sub={`${pct(d.app.read, d.app.shown)} of notices`}
          />
          <div className="card col-span-2 flex items-center px-5 py-4 text-sm text-ink-3">
            Opened means the learner clicked the notice or marked it read. Unlike email opens, nothing does it for them.
          </div>
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card
          title="Progress"
          subtitle="Every email this campaign queued"
          right={
            <Link href={`/admin/email/queue?campaign=${c.id}`} className="text-xs font-medium whitespace-nowrap text-ink-3 transition hover:text-ink">
              In the queue →
            </Link>
          }
        >
          <SegmentBar
            label="Campaign emails by status"
            parts={[
              { key: "sent", label: "✓ Sent", value: q.sent, color: C.good },
              { key: "waiting", label: "Waiting", value: waiting, color: mix(C.ink, 0.3) },
              { key: "failed", label: "✗ Failed", value: q.failed, color: C.bad },
              { key: "skipped", label: "Skipped", value: q.skipped, color: C.grad },
              { key: "cancelled", label: "Cancelled", value: q.cancelled, color: C.lineStrong },
            ]}
          />
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-4 text-sm">
            <Row k="Created">{fmtDateTime(c.createdAt)}</Row>
            {c.scheduledAt && <Row k="Scheduled for">{fmtDateTime(c.scheduledAt)}</Row>}
            <Row k="First sent">{fmtDateTime(d.firstSentAt)}</Row>
            <Row k={c.status === "cancelled" ? "Stopped" : "Finished"}>
              {c.status === "sent" ? fmtDateTime(c.sentAt) : c.status === "cancelled" ? fmtDateTime(c.updatedAt) : "—"}
            </Row>
            <p className="col-span-2 text-xs text-ink-3">Times in UTC.</p>
          </dl>
        </Card>

        <Card title="Delivery" subtitle="Sent → delivered → opened → clicked. Each rate is of the step before.">
          <FunnelBars
            stages={[
              { label: "Sent", value: q.sent },
              { label: "Delivered", value: f.delivered },
              { label: "Opened", value: f.opened, note: "Counts once per person. Apple Mail Privacy can open mail on its own, so treat it as a rough signal." },
              { label: "Clicked", value: f.clicked },
            ]}
          />
          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
            <Figure label="Bounced" value={fmtInt(f.bounced)} sub={`${pct(f.bounced, q.sent)} of sent`} tone={f.bounced ? "bad" : undefined} />
            <Figure
              label="Marked as spam"
              value={fmtInt(f.complained)}
              sub={`${pct(f.complained, f.delivered)} of delivered`}
              tone={f.complained ? "bad" : undefined}
            />
          </div>
          {!tracking && (
            <p className="mt-4 rounded-xl bg-surface-2 px-3.5 py-2.5 text-xs leading-relaxed text-ink-3">
              Delivered, opened, clicked, bounced and spam reports arrive from Resend webhooks. Set RESEND_WEBHOOK_SECRET and turn on open and click tracking
              for the domain in Resend to fill these in.
            </p>
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <Card title="Why some were skipped" subtitle="Checked again just before each email goes out">
            <Reasons items={d.skipped} empty="Nobody was skipped." />
          </Card>
          <Card title="Why some failed" subtitle="The provider's last answer, after 5 tries with backoff">
            <Reasons items={d.failed} empty="Nothing failed." tone="bad" />
            {q.failed > 0 && (
              <p className="mt-3 text-xs text-ink-3">
                Retry them one by one from the{" "}
                <Link href={`/admin/email/queue?campaign=${c.id}&status=failed`} className="text-ink-2 underline underline-offset-2 hover:text-ink">
                  queue
                </Link>
                .
              </p>
            )}
          </Card>
        </div>
        <Card title="The message" subtitle={`Rendered for ${user.email}`}>
          <EmailPreview subject={email.subject} preheader={c.preheader} html={email.html} text={email.text} />
        </Card>
      </div>
    </>
  );
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-3">{k}</dt>
      <dd className="text-right text-ink-2">{children}</dd>
    </>
  );
}
