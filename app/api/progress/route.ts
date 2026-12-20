import { z } from "zod";
import { eq } from "drizzle-orm";
import { body, json, route } from "@/lib/server/api";
import { assertSameOrigin, requestOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { ALL_LESSONS, CHAPTERS, LEVEL_ORDER, lessonId } from "@/content/curriculum";
import { enqueue, processQueue, type Payload } from "@/lib/email/queue";
import { notify } from "@/lib/notifications";
import { emailOrigin } from "@/lib/email/origin";
import { prefsOf } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

const KNOWN = new Set(ALL_LESSONS.map((l) => l.id));

async function readState(userId: string) {
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  const rows = await db.select().from(schema.progress).where(eq(schema.progress.userId, userId));
  const [ls] = await db.select().from(schema.learnerState).where(eq(schema.learnerState.userId, userId)).limit(1);
  return {
    level: user?.level ?? null,
    completed: Object.fromEntries(rows.map((r) => [r.lessonId, r.completedAt.getTime()])),
    last: ls?.last ?? null,
  };
}

export const GET = route(async () => {
  const { user } = await requireUser();
  return json(await readState(user.id), { headers: { "Cache-Control": "no-store" } });
});

const schemaIn = z.object({
  level: z.enum(LEVEL_ORDER as [string, ...string[]]).nullable().optional(),
  completed: z.record(z.string().max(80), z.number().int().positive()),
  last: z.object({ id: z.string().max(80), step: z.number().int().min(0).max(100), at: z.number().int().positive() }).nullable().optional(),
  timezone: z.string().max(64).optional(),
});

export const PUT = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const input = await body(req, schemaIn);
  const db = await getDb();
  const now = Date.now();

  // Completions only ever get added. Dates can't be in the future.
  const ids = Object.keys(input.completed).filter((id) => KNOWN.has(id));
  let added: string[] = [];
  if (ids.length) {
    const inserted = await db
      .insert(schema.progress)
      .values(ids.map((id) => ({ userId: user.id, lessonId: id, completedAt: new Date(Math.min(input.completed[id], now)) })))
      .onConflictDoNothing()
      .returning({ lessonId: schema.progress.lessonId });
    added = inserted.map((r) => r.lessonId);
  }
  if (input.level !== undefined && input.level !== user.level) {
    await db.update(schema.users).set({ level: input.level }).where(eq(schema.users.id, user.id));
  }
  if (input.timezone && input.timezone !== user.timezone) {
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: input.timezone });
      await db.update(schema.users).set({ timezone: input.timezone }).where(eq(schema.users.id, user.id));
    } catch {
      /* not a real time zone: ignore */
    }
  }
  if (input.last && KNOWN.has(input.last.id)) {
    const [ls] = await db.select().from(schema.learnerState).where(eq(schema.learnerState.userId, user.id)).limit(1);
    if (!ls?.last || ls.last.at < input.last.at) {
      await db
        .insert(schema.learnerState)
        .values({ userId: user.id, last: input.last, updatedAt: new Date() })
        .onConflictDoUpdate({ target: schema.learnerState.userId, set: { last: input.last, updatedAt: new Date() } });
    }
  }

  // A newly finished project means a finished chapter: a short note by email and in the bell (each if wanted).
  const projects = added.filter((id) => id.endsWith("/project"));
  const byEmail = !user.emailSuppressedAt && prefsOf(user.emailPrefs).progress;
  if (projects.length) {
    const origin = await emailOrigin();
    for (const id of projects) {
      const ch = CHAPTERS.find((c) => lessonId(c.slug, "project") === id);
      if (!ch) continue;
      const nextCh = CHAPTERS.find((c) => c.number === ch.number + 1);
      if (byEmail) {
        const payload: Payload<"chapterComplete"> = {
          number: ch.number,
          title: ch.title,
          next: nextCh ? { title: `Chapter ${nextCh.number}: ${nextCh.title}`, url: `${origin}/learn/${nextCh.slug}` } : undefined,
        };
        await enqueue({ userId: user.id, to: user.email, template: "chapterComplete", category: "progress", payload, dedupeKey: `chapter:${user.id}:${ch.slug}` });
      }
      await notify(
        {
          userId: user.id,
          kind: "chapter",
          category: "progress",
          title: nextCh ? `Chapter ${ch.number} done: ${ch.title}` : "You finished the whole course",
          body: nextCh ? `Next: chapter ${nextCh.number}, ${nextCh.title}.` : `From the sense–think–act loop to robots that learn, project by project. That's all ${CHAPTERS.length} chapters.`,
          href: nextCh ? `/learn/${nextCh.slug}` : "/learn",
          dedupeKey: `app:chapter:${user.id}:${ch.slug}`,
        },
        user.appPrefs,
      );
    }
    if (byEmail) await processQueue({ origin, limit: 10 });
  }
  return json(await readState(user.id));
});
