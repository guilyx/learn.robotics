import { z } from "zod";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { body, json, route, ApiError } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser, SESSION_COOKIE } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { LEVEL_ORDER } from "@/content/curriculum";
import { appPrefsOf, prefsOf } from "@/lib/db/schema";

export const PATCH = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const input = await body(
    req,
    z.object({
      name: z.string().trim().max(80).nullable().optional(),
      level: z.enum(LEVEL_ORDER as [string, ...string[]]).nullable().optional(),
      emailPrefs: z.object({ progress: z.boolean(), nudges: z.boolean(), news: z.boolean(), reminders: z.boolean(), plan: z.boolean() }).partial().optional(),
      appPrefs: z.object({ progress: z.boolean(), news: z.boolean(), reminders: z.boolean(), plan: z.boolean() }).partial().optional(),
    }),
  );
  const db = await getDb();
  const patch: Partial<typeof schema.users.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name || null;
  if (input.level !== undefined) patch.level = input.level;
  if (input.emailPrefs) patch.emailPrefs = { ...prefsOf(user.emailPrefs), ...input.emailPrefs };
  if (input.appPrefs) patch.appPrefs = { ...appPrefsOf(user.appPrefs), ...input.appPrefs };
  if (Object.keys(patch).length) await db.update(schema.users).set(patch).where(eq(schema.users.id, user.id));
  return json({ ok: true });
});

/** Delete the account and everything attached to it. The body must repeat the email address. */
export const DELETE = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const { confirm } = await body(req, z.object({ confirm: z.string() }));
  if (confirm.trim().toLowerCase() !== user.email) throw new ApiError(400, "Type your email address exactly to confirm.");
  const db = await getDb();
  await db.delete(schema.events).where(eq(schema.events.userId, user.id));
  await db.delete(schema.users).where(eq(schema.users.id, user.id)); // cascades to passkeys, sessions, progress, code
  (await cookies()).delete(SESSION_COOKIE);
  return json({ ok: true });
});
