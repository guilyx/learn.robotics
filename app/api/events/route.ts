import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { body, json, route } from "@/lib/server/api";
import { assertSameOrigin, clientIp } from "@/lib/auth/request";
import { getSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getDb, schema } from "@/lib/db";
import { ALL_LESSONS } from "@/content/curriculum";

const KNOWN = new Set(ALL_LESSONS.map((l) => l.id));

const schemaIn = z.object({
  anonId: z.string().uuid().nullable().optional(),
  events: z
    .array(z.object({ kind: z.enum(["step_view", "lesson_complete"]), lessonId: z.string().max(80), step: z.number().int().min(0).max(100) }))
    .max(50),
});

export const POST = route(async (req: Request) => {
  await assertSameOrigin();
  await rateLimit(`events:${await clientIp()}`, 600, 10 * 60);
  const { anonId, events } = await body(req, schemaIn);
  const rows = events.filter((e) => KNOWN.has(e.lessonId));
  if (!rows.length) return json({ ok: true });
  const s = await getSession();
  const db = await getDb();
  await db.insert(schema.events).values(rows.map((e) => ({ ...e, userId: s?.user.id ?? null, anonId: anonId ?? null })));
  // Someone who signs in mid-lesson is still one learner: attach their earlier anonymous events.
  if (s && anonId) {
    await db
      .update(schema.events)
      .set({ userId: s.user.id })
      .where(and(eq(schema.events.anonId, anonId), isNull(schema.events.userId)));
  }
  return json({ ok: true });
});
