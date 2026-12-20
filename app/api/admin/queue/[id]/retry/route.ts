import { eq } from "drizzle-orm";
import { ApiError, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { retry } from "@/lib/email/queue";

type Ctx = { params: Promise<{ id: string }> };

/** Put a failed, skipped or cancelled email back in the queue. It goes out on the next scheduler run. */
export const POST = route(async (_req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  await requireAdmin();
  const { id } = await ctx.params;
  if (await retry(id)) return json({ ok: true });
  const db = await getDb();
  const [row] = await db.select({ status: schema.emailQueue.status }).from(schema.emailQueue).where(eq(schema.emailQueue.id, id)).limit(1);
  if (!row) throw new ApiError(404, "That email isn't in the queue any more.");
  throw new ApiError(409, `Only failed, skipped or cancelled emails can be retried. This one is ${row.status}.`);
});
