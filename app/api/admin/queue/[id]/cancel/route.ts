import { eq } from "drizzle-orm";
import { ApiError, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { cancel } from "@/lib/email/queue";

type Ctx = { params: Promise<{ id: string }> };

/** Cancel an email that hasn't gone out yet. */
export const POST = route(async (_req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  await requireAdmin();
  const { id } = await ctx.params;
  if (await cancel(id)) return json({ ok: true });
  const db = await getDb();
  const [row] = await db.select({ status: schema.emailQueue.status }).from(schema.emailQueue).where(eq(schema.emailQueue.id, id)).limit(1);
  if (!row) throw new ApiError(404, "That email isn't in the queue any more.");
  throw new ApiError(
    409,
    row.status === "sending" ? "It's being sent right now, so it can't be cancelled." : `Only queued emails can be cancelled. This one is ${row.status}.`,
  );
});
