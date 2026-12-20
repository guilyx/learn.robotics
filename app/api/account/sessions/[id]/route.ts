import { and, eq } from "drizzle-orm";
import { json, route, ApiError } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

/** Sign out one of your sessions (ids are hashes, never the tokens themselves). */
export const DELETE = route(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const { id } = await ctx.params;
  const db = await getDb();
  const rows = await db.delete(schema.sessions).where(and(eq(schema.sessions.id, id), eq(schema.sessions.userId, user.id))).returning();
  if (!rows.length) throw new ApiError(404, "Session not found.");
  return json({ ok: true });
});
