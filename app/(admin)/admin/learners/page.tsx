import Link from "next/link";
import clsx from "clsx";
import { requireAdminPage } from "@/lib/auth/session";
import { getLearners, LEARNERS_PAGE_SIZE, type LearnerSort } from "@/lib/admin/queries";
import { fmtDate, timeAgo } from "@/lib/admin/format";
import { ALL_LESSONS } from "@/content/curriculum";
import { Accent, Empty, LevelTag, PageHeader, Pagination, RoleTag, td, th } from "@/components/admin/ui";

export const metadata = { title: "Learners" };

const SORTS: { value: LearnerSort; label: string }[] = [
  { value: "joined", label: "Joined" },
  { value: "seen", label: "Last seen" },
  { value: "completed", label: "Completed" },
];

export default async function LearnersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; sort?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 200);
  const sort: LearnerSort = SORTS.some((s) => s.value === sp.sort) ? (sp.sort as LearnerSort) : "joined";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const { rows, total } = await getLearners({ q, page, sort });
  const pages = Math.max(1, Math.ceil(total / LEARNERS_PAGE_SIZE));

  const href = (p: { q?: string; sort?: LearnerSort; page?: number }) => {
    const params = new URLSearchParams();
    const nq = p.q ?? q;
    const ns = p.sort ?? sort;
    if (nq) params.set("q", nq);
    if (ns !== "joined") params.set("sort", ns);
    if (p.page && p.page > 1) params.set("page", String(p.page));
    const s = params.toString();
    return `/admin/learners${s ? `?${s}` : ""}`;
  };
  const now = Date.now();
  const totalLessons = ALL_LESSONS.length;

  return (
    <>
      <PageHeader eyebrow="Learners" title={<>Everyone on <Accent>board</Accent>.</>}>
        Search by email. Open anyone to see their sessions, passkeys, progress and emails.
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form action="/admin/learners" method="get" className="flex w-full items-center gap-2 sm:w-auto sm:max-w-md sm:min-w-0 sm:flex-1" role="search">
          {sort !== "joined" && <input type="hidden" name="sort" value={sort} />}
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search by email</span>
            <svg viewBox="0 0 20 20" className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden>
              <circle cx="9" cy="9" r="5.5" />
              <path d="M13.2 13.2L17 17" />
            </svg>
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search by email"
              autoComplete="off"
              className="h-10 w-full rounded-full border border-line-strong bg-surface pr-4 pl-10 text-sm text-ink placeholder:text-ink-3 focus:border-ink-3 focus:outline-none"
            />
          </label>
          <button type="submit" className="h-10 shrink-0 rounded-full bg-ink px-4 text-sm font-medium text-bg transition hover:opacity-90">
            Search
          </button>
        </form>
        <div className="flex items-center gap-1 text-xs text-ink-3">
          <span className="mr-1">Sort</span>
          {SORTS.map((s) => (
            <Link
              key={s.value}
              href={href({ sort: s.value, page: 1 })}
              aria-current={s.value === sort ? "true" : undefined}
              className={clsx(
                "rounded-full px-2.5 py-1 transition",
                s.value === sort ? "bg-surface-2 font-medium text-ink" : "hover:text-ink",
              )}
            >
              {s.label}
            </Link>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <Empty title={total > 0 ? "Nothing on this page" : q ? `No learners match “${q}”` : "No learners yet"}>
          {total > 0 ? (
            <Link href={href({ page: 1 })} className="text-signal hover:underline">
              Back to page 1
            </Link>
          ) : q ? (
            <Link href="/admin/learners" className="text-signal hover:underline">
              Clear the search
            </Link>
          ) : (
            "Accounts appear here as soon as someone signs in."
          )}
        </Empty>
      ) : (
        <>
          {/* desktop table */}
          <div className="card hidden overflow-hidden md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>Email</th>
                  <th className={th}>Level</th>
                  <th className={th}>Joined</th>
                  <th className={th}>Last seen</th>
                  <th className={clsx(th, "text-right")}>Completed</th>
                  <th className={clsx(th, "text-right")}>Passkeys</th>
                  <th className={th}>Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((u) => (
                  <tr key={u.id} className="group relative transition hover:bg-surface-2/60">
                    <td className={clsx(td, "max-w-72")}>
                      <Link href={`/admin/learners/${encodeURIComponent(u.id)}`} className="block truncate font-medium text-ink after:absolute after:inset-0">
                        {u.email}
                      </Link>
                      {u.name && <span className="block truncate text-xs text-ink-3">{u.name}</span>}
                    </td>
                    <td className={td}>
                      <LevelTag level={u.level} />
                    </td>
                    <td className={clsx(td, "whitespace-nowrap text-ink-2")}>{fmtDate(u.createdAt)}</td>
                    <td className={clsx(td, "whitespace-nowrap text-ink-2")}>{timeAgo(u.lastSeenAt, now)}</td>
                    <td className={clsx(td, "text-right font-mono whitespace-nowrap tabular-nums")}>
                      <span className="text-ink">{u.completed}</span>
                      <span className="text-ink-3">/{totalLessons}</span>
                    </td>
                    <td className={clsx(td, "text-right font-mono tabular-nums", u.passkeys ? "text-ink" : "text-ink-3")}>{u.passkeys || "—"}</td>
                    <td className={td}>
                      <RoleTag role={u.role} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* phone list */}
          <ul className="card divide-y divide-line md:hidden">
            {rows.map((u) => (
              <li key={u.id}>
                <Link href={`/admin/learners/${encodeURIComponent(u.id)}`} className="block px-4 py-3 transition hover:bg-surface-2/60">
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{u.email}</span>
                    {u.role === "admin" && <RoleTag role={u.role} />}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
                    <LevelTag level={u.level} />
                    <span>
                      <span className="font-mono text-ink-2">{u.completed}</span>/{totalLessons} done
                    </span>
                    {u.passkeys > 0 && <span>{u.passkeys} passkey{u.passkeys === 1 ? "" : "s"}</span>}
                    <span>seen {timeAgo(u.lastSeenAt, now)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      <Pagination page={page} pages={pages} total={total} noun={total === 1 ? "learner" : "learners"} href={(p) => href({ page: p })} />
    </>
  );
}
