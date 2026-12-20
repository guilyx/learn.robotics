import { eq } from "drizzle-orm";
import { ApiError, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Lift a bounce/complaint suppression, e.g. after the learner fixed their mailbox.
 * If the address still bounces, the next Resend webhook suppresses it again.
 */
export const POST = route(async (_req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  await requireAdmin();
  let { id } = await ctx.params;
  try {
    id = decodeURIComponent(id);
  } catch {
    /* malformed escape: use it as is */
  }
  const db = await getDb();
  const rows = await db
    .update(schema.users)
    .set({ emailSuppressedAt: null, emailSuppressedReason: null })
    .where(eq(schema.users.id, id))
    .returning({ id: schema.users.id });
  if (!rows.length) throw new ApiError(404, "That learner doesn't exist.");
  return json({ ok: true });
});
