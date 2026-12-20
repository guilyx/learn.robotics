import { and, eq, inArray } from "drizzle-orm";
import { ApiError, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { campaignInput, loadCampaign, parseBody, toAudience } from "@/lib/admin/email";
import { EDITABLE } from "@/lib/admin/email-meta";

type Ctx = { params: Promise<{ id: string }> };

/** Edit a draft or a scheduled campaign. A scheduled one stays scheduled. */
export const PATCH = route(async (req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  await requireAdmin();
  const { id } = await ctx.params;
  const input = await parseBody(req, campaignInput.partial());
  const db = await getDb();
  const rows = await db
    .update(schema.campaigns)
    .set({
      ...(input.name !== undefined && { name: input.name || "Untitled campaign" }),
      ...(input.subject !== undefined && { subject: input.subject }),
      ...(input.preheader !== undefined && { preheader: input.preheader }),
      ...(input.body !== undefined && { body: input.body }),
      ...(input.category !== undefined && { category: input.category }),
      ...(input.channels !== undefined && { channels: input.channels }),
      ...(input.audience !== undefined && { audience: toAudience(input.audience) }),
      updatedAt: new Date(),
    })
    .where(and(eq(schema.campaigns.id, id), inArray(schema.campaigns.status, [...EDITABLE])))
    .returning({ id: schema.campaigns.id, status: schema.campaigns.status, updatedAt: schema.campaigns.updatedAt });
  if (!rows.length) {
    const c = await loadCampaign(id);
    throw new ApiError(409, `This campaign is ${c.status}, so it can't be changed any more.`);
  }
  return json({ ok: true, ...rows[0] });
});

/** Delete a draft. Anything that has been scheduled or sent stays, for the record. */
export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  await requireAdmin();
  const { id } = await ctx.params;
  const db = await getDb();
  const rows = await db
    .delete(schema.campaigns)
    .where(and(eq(schema.campaigns.id, id), eq(schema.campaigns.status, "draft")))
    .returning({ id: schema.campaigns.id });
  if (!rows.length) {
    const c = await loadCampaign(id);
    throw new ApiError(409, c.status === "scheduled" ? "Unschedule it first, then delete the draft." : `Only drafts can be deleted. This one is ${c.status}.`);
  }
  return json({ ok: true });
});
