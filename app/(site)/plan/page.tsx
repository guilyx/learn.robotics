import type { Metadata } from "next";
import { PlanBuilder } from "@/components/plan/PlanBuilder";

export const metadata: Metadata = { title: "Your plan", description: "Pick your days and session length. See the whole course on a calendar, with reminders." };

export default function PlanPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-12 sm:px-8 sm:pt-16">
      <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">Plan</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
        A little, <span className="display text-signal italic">often</span>.
      </h1>
      <p className="mt-4 mb-10 max-w-xl text-lg text-ink-2">
        Pick your days and how long you have. We lay out every lesson on a calendar, tell you when you&apos;ll finish, and nudge you
        when it&apos;s time.
      </p>
      <PlanBuilder />
    </div>
  );
}
