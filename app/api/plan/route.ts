import { z } from "zod";
import { eq } from "drizzle-orm";
import { body, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { appPrefsOf, prefsOf, type StudyPlan } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const { user } = await requireUser();
  const prefs = prefsOf(user.emailPrefs);
  const app = appPrefsOf(user.appPrefs);
  return json(
    { plan: user.studyPlan ?? null, timezone: user.timezone, reminders: prefs.reminders, weekly: prefs.plan, appReminders: app.reminders, appWeekly: app.plan },
    { headers: { "Cache-Control": "no-store" } },
  );
});

const input = z.object({
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  minutes: z.number().int().min(5).max(180),
  reminderTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
  timezone: z.string().max(64).optional(),
  reminders: z.boolean().optional(),
  weekly: z.boolean().optional(),
  appReminders: z.boolean().optional(),
  appWeekly: z.boolean().optional(),
});

/** Save the study rhythm (and the reminder / "your week" switches, by email and in the app). */
export const PUT = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const v = await body(req, input);
  let timezone = user.timezone;
  if (v.timezone) {
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: v.timezone });
      timezone = v.timezone;
    } catch {
      /* ignore bad zone */
    }
  }
  const plan: StudyPlan = {
    days: [...new Set(v.days)].sort(),
    minutes: v.minutes,
    reminderTime: v.reminderTime,
    startedAt: user.studyPlan?.startedAt ?? Date.now(),
  };
  const prefs = prefsOf(user.emailPrefs);
  const app = appPrefsOf(user.appPrefs);
  const db = await getDb();
  await db
    .update(schema.users)
    .set({
      studyPlan: plan,
      timezone,
      emailPrefs: { ...prefs, reminders: v.reminders ?? prefs.reminders, plan: v.weekly ?? prefs.plan },
      appPrefs: { ...app, reminders: v.appReminders ?? app.reminders, plan: v.appWeekly ?? app.plan },
    })
    .where(eq(schema.users.id, user.id));
  return json({ ok: true, plan });
});

export const DELETE = route(async () => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const db = await getDb();
  await db.update(schema.users).set({ studyPlan: null }).where(eq(schema.users.id, user.id));
  return json({ ok: true });
});
