import { and, eq, ne } from "drizzle-orm";
import { json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

/** Sign out everywhere except this device. */
export const POST = route(async () => {
  await assertSameOrigin();
  const { user, session } = await requireUser();
  const db = await getDb();
  const rows = await db.delete(schema.sessions).where(and(eq(schema.sessions.userId, user.id), ne(schema.sessions.id, session.id))).returning();
  return json({ ok: true, signedOut: rows.length });
});
