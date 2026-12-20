import type { Metadata } from "next";
import Link from "next/link";
import { verifyUnsubscribe } from "@/lib/email/send";

export const metadata: Metadata = { title: "Email preferences", robots: { index: false } };
export const dynamic = "force-dynamic";

const WHAT: Record<string, string> = {
  progress: "progress emails (chapter complete and weekly summaries)",
  nudges: "reminders",
  news: "news about new chapters",
};

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const valid = verifyUnsubscribe(q.u ?? "", q.c ?? "", q.s ?? "");
  const what = WHAT[q.c ?? ""] ?? "these emails";
  const action = `/api/email/unsubscribe?${new URLSearchParams({ u: q.u ?? "", c: q.c ?? "", s: q.s ?? "" })}`;

  return (
    <div className="mx-auto max-w-md px-5 pt-20 text-center">
      <div className="card p-8">
        {!valid ? (
          <>
            <h1 className="text-2xl font-semibold text-ink">This link doesn&apos;t work</h1>
            <p className="mt-2 text-ink-2">It may be incomplete. You can change emails from your account page.</p>
          </>
        ) : q.done ? (
          <>
            <h1 className="text-2xl font-semibold text-ink">Done</h1>
            <p className="mt-2 text-ink-2">You won&apos;t get {what} any more. Sign-in codes still arrive when you ask for them.</p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold text-ink">Turn off {what}?</h1>
            <p className="mt-2 text-ink-2">You can switch them back on from your account page.</p>
            <form method="post" action={action} className="mt-6">
              <button className="h-12 w-full rounded-full bg-signal font-semibold text-signal-ink">Turn them off</button>
            </form>
          </>
        )}
        <Link href="/account" className="mt-6 inline-block text-sm text-ink-3 hover:text-ink">
          Email preferences →
        </Link>
      </div>
    </div>
  );
}
