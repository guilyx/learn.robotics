import { json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { emailOrigin } from "@/lib/email/origin";
import { processQueue } from "@/lib/email/queue";
import { tick } from "@/lib/email/scheduler";
import { finishCampaigns, recordTick } from "@/lib/admin/email";

export const maxDuration = 60;

/** "Run scheduler now": schedules what's due (reminders, plans, digests, nudges, campaigns) and sends the queue. */
export const POST = route(async () => {
  await assertSameOrigin();
  const { user } = await requireAdmin();
  await rateLimit(`admin-tick:${user.id}`, 30, 10 * 60);
  const origin = await emailOrigin();
  const now = new Date();
  const result = await tick({ origin, now, force: true });
  // tick() only sends rows due at its start, and what it just queued is stamped a moment later.
  // A second pass sends those too, so the button does what it says.
  const more = await processQueue({ origin, limit: 200 });
  await finishCampaigns();
  await recordTick(now);
  return json({
    ok: true,
    at: now.toISOString(),
    ...result,
    sent: (result.sent ?? 0) + more.sent,
    skipped: (result.skipped ?? 0) + more.skipped,
    failed: (result.failed ?? 0) + more.failed,
    retried: (result.retried ?? 0) + more.retried,
  });
});
