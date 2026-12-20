import { eq } from "drizzle-orm";
import { json, route, ApiError } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getDb, schema } from "@/lib/db";
import { ALL_LESSONS, type Level } from "@/content/curriculum";
import { buildPlan, byWeek, localParts, shortDate } from "@/lib/plan";
import { enqueue, processQueue, type Payload } from "@/lib/email/queue";
import { emailOrigin } from "@/lib/email/origin";

/** "Email me my plan": the next two weeks plus the finish date, sent right away. */
export const POST = route(async () => {
  await assertSameOrigin();
  const { user } = await requireUser();
  if (!user.studyPlan) throw new ApiError(400, "Save a plan first.");
  await rateLimit(`plan-email:${user.id}`, 5, 60 * 60);
  const db = await getDb();
  const done = new Set((await db.select().from(schema.progress).where(eq(schema.progress.userId, user.id))).map((r) => r.lessonId));
  const today = localParts(user.timezone).date;
  const plan = buildPlan({ rhythm: user.studyPlan, completed: done, level: user.level as Level | null, today });
  const origin = await emailOrigin();
  const sessions = byWeek(plan.sessions)
    .slice(0, 2)
    .flatMap((w) => w.sessions);
  const payload: Payload<"studyPlan"> = {
    kind: "new",
    sessions: sessions.map((s) => ({
      label: shortDate(s.date),
      minutes: s.minutes,
      lessons: s.lessons.map((l) => ({ title: l.title, minutes: l.minutes, url: `${origin}${l.href}`, project: l.kind === "project" })),
    })),
    finishDate: plan.finishDate ? shortDate(plan.finishDate) : null,
    done: done.size,
    total: ALL_LESSONS.length,
  };
  // The learner asked for it, so it's transactional: it doesn't depend on the plan-email switch.
  await enqueue({ userId: user.id, to: user.email, template: "studyPlan", category: "transactional", payload });
  const res = await processQueue({ origin, limit: 5 });
  return json({ ok: true, sent: res.sent > 0 });
});
