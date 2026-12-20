import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { ApiError, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { assertSendable, loadCampaign, parseBody } from "@/lib/admin/email";
import { EDITABLE } from "@/lib/admin/email-meta";
import { DAY } from "@/lib/admin/format";

type Ctx = { params: Promise<{ id: string }> };

/** Schedule (or reschedule) a campaign. The scheduler launches it when the time comes. */
export const POST = route(async (req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  await requireAdmin();
  const { id } = await ctx.params;
  const { at } = await parseBody(req, z.object({ at: z.string().max(64) }));
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) throw new ApiError(400, "That date isn't valid.");
  if (when.getTime() <= Date.now()) throw new ApiError(400, "Pick a time in the future.");
  if (when.getTime() > Date.now() + 365 * DAY) throw new ApiError(400, "Pick a time within the next year.");

  const c = await loadCampaign(id);
  if (!EDITABLE.includes(c.status)) throw new ApiError(409, `This campaign is ${c.status}, so it can't be scheduled.`);
  assertSendable(c);

  const db = await getDb();
  const rows = await db
    .update(schema.campaigns)
    .set({ status: "scheduled", scheduledAt: when, updatedAt: new Date() })
    .where(and(eq(schema.campaigns.id, id), inArray(schema.campaigns.status, [...EDITABLE])))
    .returning({ scheduledAt: schema.campaigns.scheduledAt });
  if (!rows.length) throw new ApiError(409, "This campaign just started sending, so it can't be scheduled.");
  return json({ ok: true, scheduledAt: rows[0].scheduledAt });
});
