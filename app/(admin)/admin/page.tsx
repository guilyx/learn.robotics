import Link from "next/link";
import { requireAdminPage } from "@/lib/auth/session";
import { getOverview } from "@/lib/admin/queries";
import { fmtInt, fmtPct, timeAgo } from "@/lib/admin/format";
import { Accent, Card, LevelTag, PageHeader, SegmentBar, Stat } from "@/components/admin/ui";
import { DailyColumns } from "@/components/admin/charts";
import { C } from "@/lib/palette";

export const metadata = { title: "Overview" };

export default async function AdminOverview() {
  await requireAdminPage();
  const o = await getOverview();
  const passkeyShare = o.learners ? o.withPasskey / o.learners : 0;
  const signups30 = o.signups.reduce((s, d) => s + d.value, 0);
  const done30 = o.completions.reduce((s, d) => s + d.value, 0);

  return (
    <>
      <PageHeader eyebrow="Overview" title={<>How the course is <Accent>doing</Accent>.</>}>
        Accounts, activity and completions. Weeks are the last 7 days; charts group by UTC day.
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Learners" value={fmtInt(o.learners)} sub="accounts, not admins" />
        <Stat label="New this week" value={fmtInt(o.new7)} delta={{ value: o.new7 - o.newPrev, vs: "vs last week" }} />
        <Stat
          label="Active this week"
          value={fmtInt(o.active7)}
          sub={o.learners ? `${fmtPct(o.active7 / o.learners)} of learners` : undefined}
        />
        <Stat
          label="Completed this week"
          value={fmtInt(o.done7)}
          delta={{ value: o.done7 - o.donePrev, vs: "vs last week" }}
        />
        <Stat
          label="Passkey adoption"
          value={fmtPct(passkeyShare)}
          meter={passkeyShare}
          sub={`${fmtInt(o.withPasskey)} of ${fmtInt(o.learners)} learners`}
          className="col-span-2 md:col-span-1"
        />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card
          title="Sign-ups per day"
          subtitle="Last 30 days · new accounts"
          right={<Total value={signups30} label="in 30 days" />}
        >
          <DailyColumns data={o.signups} color={C.a} unit="sign-ups" unitOne="sign-up" label="Sign-ups per day, last 30 days" />
        </Card>
        <Card
          title="Lessons completed per day"
          subtitle="Last 30 days · signed-in and signed-out learners"
          right={<Total value={done30} label="in 30 days" />}
        >
          <DailyColumns data={o.completions} color={C.signal} unit="completions" unitOne="completion" label="Lessons completed per day, last 30 days" />
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card title="Level" subtitle="What learners picked as their starting depth">
          <SegmentBar
            label="Learners by level"
            parts={[
              { key: "explorer", label: "Explorer · new to robots", value: o.levels.explorer, color: "var(--color-explorer)" },
              { key: "builder", label: "Builder · has used it", value: o.levels.builder, color: "var(--color-builder)" },
              { key: "researcher", label: "Researcher · knows a lot", value: o.levels.researcher, color: "var(--color-researcher)" },
              { key: "unset", label: "Not picked yet", value: o.levels.unset, color: C.lineStrong },
            ]}
          />
        </Card>
        <Card
          title="Newest learners"
          right={
            <Link href="/admin/learners" className="text-xs font-medium text-ink-3 transition hover:text-ink">
              All learners →
            </Link>
          }
          bodyClassName="px-2 pt-2 pb-2"
        >
          {o.recent.length === 0 ? (
            <p className="px-3 py-6 text-sm text-ink-3">Nobody has signed up yet.</p>
          ) : (
            <ul>
              {o.recent.map((u) => (
                <li key={u.id}>
                  <Link
                    href={`/admin/learners/${encodeURIComponent(u.id)}`}
                    className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition hover:bg-surface-2"
                  >
                    <span className="min-w-0 flex-1 truncate text-ink">{u.email}</span>
                    <span className="hidden text-xs sm:block">
                      <LevelTag level={u.level} />
                    </span>
                    <span className="w-20 shrink-0 text-right text-xs text-ink-3">{timeAgo(u.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function Total({ value, label }: { value: number; label: string }) {
  return (
    <p className="shrink-0 text-right">
      <span className="block font-mono text-lg font-semibold text-ink tabular-nums">{fmtInt(value)}</span>
      <span className="block text-[11px] text-ink-3">{label}</span>
    </p>
  );
}
