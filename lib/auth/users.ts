import "server-only";
import { count, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/server/env";
import { newId } from "./crypto";

export const normalizeEmail = (e: string) => e.trim().toLowerCase();

/** Find or create a user by a verified email. Admin role comes from ADMIN_EMAILS. */
export async function upsertVerifiedUser(emailRaw: string) {
  const db = await getDb();
  const email = normalizeEmail(emailRaw);
  const role = env.adminEmails.includes(email) ? "admin" : "learner";
  const existing = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (existing[0]) {
    const u = existing[0];
    const patch: Partial<typeof schema.users.$inferInsert> = {};
    if (!u.emailVerifiedAt) patch.emailVerifiedAt = new Date();
    if (role === "admin" && u.role !== "admin") patch.role = "admin";
    if (Object.keys(patch).length) await db.update(schema.users).set(patch).where(eq(schema.users.id, u.id));
    return { user: { ...u, ...patch }, isNew: false };
  }
  const [user] = await db
    .insert(schema.users)
    .values({ id: newId(), email, role, emailVerifiedAt: new Date() })
    .returning();
  return { user, isNew: true };
}

export async function passkeyCount(userId: string) {
  const db = await getDb();
  const [r] = await db.select({ n: count() }).from(schema.passkeys).where(eq(schema.passkeys.userId, userId));
  return Number(r?.n ?? 0);
}
