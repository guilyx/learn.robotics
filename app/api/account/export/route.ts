import { eq } from "drizzle-orm";
import { route } from "@/lib/server/api";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Everything we store about you, as JSON. */
export const GET = route(async () => {
  const { user } = await requireUser();
  const db = await getDb();
  const [passkeys, sessions, progress, state, code, events, emails, notifications] = await Promise.all([
    db.select({ name: schema.passkeys.name, createdAt: schema.passkeys.createdAt, lastUsedAt: schema.passkeys.lastUsedAt, deviceType: schema.passkeys.deviceType, backedUp: schema.passkeys.backedUp }).from(schema.passkeys).where(eq(schema.passkeys.userId, user.id)),
    db.select({ createdAt: schema.sessions.createdAt, lastSeenAt: schema.sessions.lastSeenAt, userAgent: schema.sessions.userAgent, method: schema.sessions.method }).from(schema.sessions).where(eq(schema.sessions.userId, user.id)),
    db.select().from(schema.progress).where(eq(schema.progress.userId, user.id)),
    db.select().from(schema.learnerState).where(eq(schema.learnerState.userId, user.id)),
    db.select().from(schema.codeSaves).where(eq(schema.codeSaves.userId, user.id)),
    db.select({ kind: schema.events.kind, lessonId: schema.events.lessonId, step: schema.events.step, at: schema.events.at }).from(schema.events).where(eq(schema.events.userId, user.id)),
    db.select({ template: schema.emails.template, subject: schema.emails.subject, status: schema.emails.status, createdAt: schema.emails.createdAt }).from(schema.emails).where(eq(schema.emails.userId, user.id)),
    db.select({ kind: schema.notifications.kind, title: schema.notifications.title, body: schema.notifications.body, createdAt: schema.notifications.createdAt, readAt: schema.notifications.readAt }).from(schema.notifications).where(eq(schema.notifications.userId, user.id)),
  ]);
  const data = {
    exportedAt: new Date().toISOString(),
    account: { email: user.email, name: user.name, level: user.level, role: user.role, createdAt: user.createdAt, emailPrefs: user.emailPrefs, appPrefs: user.appPrefs, timezone: user.timezone, studyPlan: user.studyPlan },
    passkeys,
    sessions,
    progress,
    learnerState: state[0] ?? null,
    code,
    events,
    emails,
    notifications,
  };
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="learn-robotics-export-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
