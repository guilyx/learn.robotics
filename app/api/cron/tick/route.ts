import { json, route } from "@/lib/server/api";
import { assertCron } from "@/lib/server/cron";
import { env } from "@/lib/server/env";
import { emailOrigin } from "@/lib/email/origin";
import { tick } from "@/lib/email/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Runs the email scheduler: reminders, weekly plans, digests, nudges, campaigns, then the queue.
 * Called by Vercel Cron (Authorization: Bearer $CRON_SECRET) or any external scheduler.
 * Outside production, ?now=2026-12-21T18:05:00Z simulates a moment in time (used by tests).
 */
export const GET = route(async (req: Request) => {
  await assertCron();
  const q = new URL(req.url).searchParams.get("now");
  const now = q && !env.isProd ? new Date(q) : new Date();
  return json(await tick({ origin: await emailOrigin(), now, force: true }));
});
