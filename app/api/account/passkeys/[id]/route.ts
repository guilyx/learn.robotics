import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { body, json, route, ApiError } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route(async (req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const { id } = await ctx.params;
  const { name } = await body(req, z.object({ name: z.string().trim().min(1).max(60) }));
  const db = await getDb();
  const rows = await db.update(schema.passkeys).set({ name }).where(and(eq(schema.passkeys.id, id), eq(schema.passkeys.userId, user.id))).returning();
  if (!rows.length) throw new ApiError(404, "Passkey not found.");
  return json({ ok: true });
});

export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const { id } = await ctx.params;
  const db = await getDb();
  const rows = await db.delete(schema.passkeys).where(and(eq(schema.passkeys.id, id), eq(schema.passkeys.userId, user.id))).returning();
  if (!rows.length) throw new ApiError(404, "Passkey not found.");
  return json({ ok: true });
});
