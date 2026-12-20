import { and, count, eq, inArray } from "drizzle-orm";
import { ApiError, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { emailOrigin } from "@/lib/email/origin";
import { campaignReach } from "@/lib/email/audience";
import { processQueue } from "@/lib/email/queue";
import { launchCampaign } from "@/lib/email/scheduler";
import { assertSendable, finishCampaigns, loadCampaign } from "@/lib/admin/email";
import { EDITABLE } from "@/lib/admin/email-meta";

export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

/**
 * Send now: queue one email per recipient, then work through the first 200 straight away.
 * Whatever is left goes out on the next scheduler runs.
 */
export const POST = route(async (_req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  await requireAdmin();
  const { id } = await ctx.params;
  const c = await loadCampaign(id);
  if (!EDITABLE.includes(c.status)) throw new ApiError(409, `This campaign is already ${c.status}.`);
  assertSendable(c);
  const reach = await campaignReach(c);
  if (reach.email + reach.app === 0) throw new ApiError(400, "Nobody matches this audience, so there's no one to send it to.");

  const origin = await emailOrigin();
  const queued = await launchCampaign(id, new Date(), origin);
  const processed = await processQueue({ origin, limit: 200 });

  // Mark it sent if everything went out in this pass (otherwise the scheduler does it later).
  const done = (await finishCampaigns(id)).length > 0;
  const db = await getDb();
  const [left] = await db
    .select({ n: count() })
    .from(schema.emailQueue)
    .where(and(eq(schema.emailQueue.campaignId, id), inArray(schema.emailQueue.status, ["queued", "sending"])));
  return json({ ok: true, queued, ...processed, remaining: Number(left?.n ?? 0), status: done ? "sent" : "sending" });
});
