import Link from "next/link";
import clsx from "clsx";
import { requireAdminPage } from "@/lib/auth/session";
import { requestOrigin } from "@/lib/auth/request";
import { env } from "@/lib/server/env";
import { EMAIL_PAGE_SIZE, getEmailLog } from "@/lib/admin/queries";
import { getBacklog, getDeliverability } from "@/lib/admin/email";
import { fmtDateTime, fmtInt, fmtPct } from "@/lib/admin/format";
import { galleryItems, sampleEmail, templateInfo, TEMPLATE_NAMES } from "@/lib/admin/email-samples";
import { Accent, Empty, EmailStatus, FilterLinks, PageHeader, Pagination, Pill, SectionTitle, Stat, td, th } from "@/components/admin/ui";
import { DeliveryNote, Figure } from "@/components/admin/email-ui";
import { TestSendButton } from "@/components/admin/TestSendButton";

export const metadata = { title: "Email" };

const STATUSES = ["sent", "logged", "failed"] as const;

export default async function EmailPage({ searchParams }: { searchParams: Promise<{ status?: string; template?: string; page?: string }> }) {
  const { user } = await requireAdminPage();
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status);
  const template = TEMPLATE_NAMES.find((t) => t === sp.template);
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const [log, dlv, backlog] = await Promise.all([getEmailLog({ status, template, page }), getDeliverability(30), getBacklog()]);
  const rate = (n: number, of: number) => (of > 0 ? fmtPct(n / of, n / of < 0.1 && n > 0 ? 1 : 0) : "—");
  const pages = Math.max(1, Math.ceil(log.total / EMAIL_PAGE_SIZE));
  const origin = await requestOrigin();

  const href = (p: { status?: string | null; template?: string | null; page?: number }) => {
    const q = new URLSearchParams();
    const s = p.status === undefined ? status : p.status;
    const t = p.template === undefined ? template : p.template;
    if (s) q.set("status", s);
    if (t) q.set("template", t);
    if (p.page && p.page > 1) q.set("page", String(p.page));
    const str = q.toString();
    return `/admin/email${str ? `?${str}` : ""}`;
  };

  return (
    <>
      <PageHeader
        eyebrow="Email"
        title={<>What we <Accent>sent</Accent>.</>}
        actions={
          <>
            <Link href="/admin/email/campaigns" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-[13px] font-medium text-ink-2 transition hover:border-ink-3 hover:text-ink">
              Campaigns <span aria-hidden>→</span>
            </Link>
            <Link href="/admin/email/queue" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-[13px] font-medium text-ink-2 transition hover:border-ink-3 hover:text-ink">
              Queue
              {backlog.dueNow + backlog.later > 0 && <span className="font-mono text-xs text-ink-3 tabular-nums">{fmtInt(backlog.dueNow + backlog.later)}</span>}
              <span aria-hidden>→</span>
            </Link>
          </>
        }
      >
        Every email the site sends is logged here.{" "}
        {env.emailTransport === "resend"
          ? "Emails go out through Resend."
          : "There's no RESEND_API_KEY, so emails are only logged (to the server console and this table)."}
      </PageHeader>

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Sent" value={fmtInt(log.last30.sent)} sub="last 30 days" />
        <Stat label="Logged only" value={fmtInt(log.last30.logged)} sub="last 30 days" />
        <Stat
          label="Failed"
          value={<span className={log.last30.failed ? "text-bad" : undefined}>{fmtInt(log.last30.failed)}</span>}
          sub="last 30 days"
        />
      </div>

      <section className="card mt-3 px-5 pt-4 pb-5" aria-labelledby="deliverability">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="deliverability" className="text-[15px] font-semibold text-ink">
            Deliverability
          </h2>
          <p className="text-xs text-ink-3">Last 30 days · from Resend webhooks{env.resendWebhookSecret ? "" : " (RESEND_WEBHOOK_SECRET isn't set)"}</p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4 xl:grid-cols-7">
          <Figure label="Sent" value={fmtInt(dlv.sent)} sub="through Resend" />
          <Figure label="Delivered" value={fmtInt(dlv.delivered)} sub={`${rate(dlv.delivered, dlv.sent)} of sent`} />
          <Figure label="Opened" value={fmtInt(dlv.opened)} sub={`${rate(dlv.opened, dlv.delivered)} of delivered`} />
          <Figure label="Clicked" value={fmtInt(dlv.clicked)} sub={`${rate(dlv.clicked, dlv.delivered)} of delivered`} />
          <Figure label="Bounced" value={fmtInt(dlv.bounced)} sub={`${rate(dlv.bounced, dlv.sent)} of sent`} tone={dlv.bounced ? "bad" : undefined} />
          <Figure label="Spam reports" value={fmtInt(dlv.complained)} sub={`${rate(dlv.complained, dlv.delivered)} of delivered`} tone={dlv.complained ? "bad" : undefined} />
          <Figure label="Suppressed" value={fmtInt(dlv.suppressed)} sub="account mail only" />
        </div>
        <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-ink-3">
          Keep bounces under 2% and spam reports under 0.1%, or inbox providers start filtering. Hard bounces and spam reports suppress the address
          automatically; lift it from the learner&apos;s page.
        </p>
      </section>

      <SectionTitle right={<a href="#templates" className="text-xs font-medium text-ink-3 hover:text-ink">Templates ↓</a>}>Log</SectionTitle>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FilterLinks
          label="Status"
          value={status ?? "all"}
          options={[{ value: "all", label: "All", href: href({ status: null, page: 1 }) }, ...STATUSES.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1), href: href({ status: s, page: 1 }) }))]}
        />
        <FilterLinks
          label="Template"
          value={template ?? "all"}
          options={[
            { value: "all", label: "Any template", href: href({ template: null, page: 1 }) },
            ...TEMPLATE_NAMES.map((t) => ({ value: t, label: templateInfo(t).label, href: href({ template: t, page: 1 }) })),
          ]}
        />
      </div>

      {log.rows.length === 0 ? (
        <Empty title="No emails here">{status || template ? "Nothing matches these filters." : "Nothing has been sent yet."}</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className={th}>Status</th>
                <th className={th}>Template</th>
                <th className={th}>To</th>
                <th className={th}>Subject</th>
                <th className={clsx(th, "text-right")}>Time (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {log.rows.map((m) => (
                <tr key={m.id} className="align-top">
                  <td className={td}>
                    <EmailStatus status={m.status} />
                    <DeliveryNote m={m} block />
                  </td>
                  <td className={clsx(td, "whitespace-nowrap text-ink-2")}>{templateInfo(m.template).label}</td>
                  <td className={clsx(td, "max-w-56")}>
                    {m.userId ? (
                      <Link href={`/admin/learners/${encodeURIComponent(m.userId)}`} className="block truncate text-ink hover:text-signal">
                        {m.to}
                      </Link>
                    ) : (
                      <span className="block truncate text-ink-2">{m.to}</span>
                    )}
                  </td>
                  <td className={clsx(td, "max-w-96")}>
                    <span className="block truncate text-ink-2">{m.subject}</span>
                    {m.error && <span className="mt-0.5 block text-xs break-words text-bad">{m.error}</span>}
                  </td>
                  <td className={clsx(td, "text-right whitespace-nowrap text-ink-3")}>{fmtDateTime(m.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pages={pages} total={log.total} noun={log.total === 1 ? "email" : "emails"} href={(p) => href({ page: p })} />

      <SectionTitle>
        <span id="templates" className="scroll-mt-32">
          Templates
        </span>
      </SectionTitle>
      <p className="-mt-2 mb-5 max-w-2xl text-sm text-ink-2">
        Rendered with sample data, exactly as a mail client gets them (always in the light palette). A test goes to{" "}
        <span className="text-ink">{user.email}</span> with “[Test]” in the subject.
      </p>
      <div className="grid gap-3 xl:grid-cols-2">
        {galleryItems().map((item) => {
          const name = item.template;
          const info = item;
          const email = sampleEmail(name, origin, user.id, item.variant);
          return (
            <section key={item.key} className="card flex min-w-0 flex-col overflow-hidden">
              <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-4 pb-3">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                    {info.label}
                    <Pill tone="quiet">{info.kind}</Pill>
                  </h3>
                  {info.when && <p className="mt-0.5 text-xs text-ink-3">{info.when}</p>}
                </div>
                <span className="font-mono text-[11px] text-ink-3">{item.key}</span>
              </header>
              {email ? (
                <>
                  <p className="mx-5 truncate rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink-2">
                    <span className="text-ink-3">Subject </span>
                    {email.subject}
                  </p>
                  <div className="mx-5 mt-3 overflow-hidden rounded-xl border border-line">
                    <iframe
                      title={`${info.label} email preview`}
                      srcDoc={email.html}
                      sandbox=""
                      className="block h-[30rem] w-full bg-bg"
                    />
                  </div>
                  <details className="group mx-5 mt-3">
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs text-ink-3 select-none hover:text-ink-2">
                      <span className="transition group-open:rotate-90" aria-hidden>
                        ›
                      </span>
                      Plain-text version
                    </summary>
                    <pre className="mt-2 max-h-56 overflow-auto rounded-xl bg-surface-2 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-ink-2">
                      {email.text}
                    </pre>
                  </details>
                  <div className="mt-auto px-5 pt-3 pb-4">
                    <TestSendButton template={name} variant={item.variant} to={user.email} />
                  </div>
                </>
              ) : (
                <p className="px-5 pb-5 text-sm text-ink-3">No sample data for this template yet (add one in lib/admin/email-samples.ts).</p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
