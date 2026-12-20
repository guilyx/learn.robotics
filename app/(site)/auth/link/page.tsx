import type { Metadata } from "next";
import { LogoMark } from "@/components/brand/Logo";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Landing page for the one-tap link in sign-in emails. Opening the link changes nothing:
 * mail security scanners open links too, and would otherwise use up the one-time link.
 */
export default async function LinkPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  return (
    <div className="mx-auto max-w-md px-5 pt-20 text-center">
      <LogoMark className="mx-auto size-12 text-ink" animated />
      <div className="card mt-6 p-8">
        <h1 className="text-2xl font-semibold text-ink">Sign in to learn.robotics</h1>
        <p className="mt-2 text-ink-2">One tap and you&apos;re in.</p>
        <form method="post" action="/api/auth/link" className="mt-6">
          <input type="hidden" name="t" value={t ?? ""} />
          <button className="h-12 w-full rounded-full bg-signal font-semibold text-signal-ink transition hover:brightness-110">Continue</button>
        </form>
      </div>
    </div>
  );
}
