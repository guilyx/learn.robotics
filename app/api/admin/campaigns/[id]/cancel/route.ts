import { and, eq } from "drizzle-orm";
import { ApiError, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { loadCampaign } from "@/lib/admin/email";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Scheduled → back to a draft. Sending → stop: every email still waiting in the queue is
 * cancelled and the campaign is marked cancelled (what already went out stays sent).
 */
export const POST = route(async (_req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  await requireAdmin();
  const { id } = await ctx.params;
  const c = await loadCampaign(id);
  const db = await getDb();
  const now = new Date();

  if (c.status === "scheduled") {
    const rows = await db
      .update(schema.campaigns)
      .set({ status: "draft", scheduledAt: null, updatedAt: now })
      .where(and(eq(schema.campaigns.id, id), eq(schema.campaigns.status, "scheduled")))
      .returning({ id: schema.campaigns.id });
    if (!rows.length) throw new ApiError(409, "It just started sending. Try again to stop it.");
    return json({ ok: true, status: "draft", cancelled: 0 });
  }

  if (c.status === "sending") {
    const stopped = await db
      .update(schema.emailQueue)
      .set({ status: "cancelled", lastError: "campaign cancelled", updatedAt: now })
      .where(and(eq(schema.emailQueue.campaignId, id), eq(schema.emailQueue.status, "queued")))
      .returning({ id: schema.emailQueue.id });
    await db.update(schema.campaigns).set({ status: "cancelled", updatedAt: now }).where(eq(schema.campaigns.id, id));
    return json({ ok: true, status: "cancelled", cancelled: stopped.length });
  }

  throw new ApiError(409, c.status === "draft" ? "It's a draft, so there's nothing to cancel." : `This campaign is already ${c.status}.`);
});
