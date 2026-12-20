import "server-only";
import fs from "node:fs";
import path from "node:path";
import { and, asc, count, desc, eq, getTableName, gte, ilike, lt, ne, or, sql, type AnyColumn } from "drizzle-orm";
import { bigint, pgSchema, serial, text, type PgTable } from "drizzle-orm/pg-core";
import { databaseKind, getDb, schema } from "@/lib/db";
import { env } from "@/lib/server/env";
import { CHAPTERS, lessonId, type ChapterMeta, type LessonKind } from "@/content/curriculum";
import { lessonStepTitles } from "./steps";
import { DAY, lastDays, startOfDays } from "./format";

const { users, passkeys, sessions, progress, events, emails, learnerState } = schema;

/** A learner in the event stream: the account when signed in, otherwise the anonymous id. */
const actor = sql`coalesce(${events.userId}, ${events.anonId})`;
const distinctActors = sql<number>`count(distinct ${actor})`.mapWith(Number);
/** Distinct (learner, lesson) pairs, so re-completing a lesson doesn't count twice. */
const distinctCompletions = sql<number>`count(distinct (${actor} || '|' || ${events.lessonId}))`.mapWith(Number);
const utcDay = (col: AnyColumn) => sql<string>`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD')`;

const first = (rows: { n: number }[]) => Number(rows[0]?.n ?? 0);
const isLearner = ne(users.role, "admin");

export interface DailyPoint {
  key: string;
  value: number;
}

function fillDays(rows: { day: string; n: number }[], days: number, now: Date): DailyPoint[] {
  const by = new Map(rows.map((r) => [r.day, Number(r.n)]));
  return lastDays(days, now).map((key) => ({ key, value: by.get(key) ?? 0 }));
}

/* ───────────── overview ───────────── */

export async function getOverview(now = new Date()) {
  const db = await getDb();
  const d7 = new Date(now.getTime() - 7 * DAY);
  const d14 = new Date(now.getTime() - 14 * DAY);
  const since30 = startOfDays(30, now);
  const complete = eq(events.kind, "lesson_complete");
  const signupDay = utcDay(users.createdAt);
  const eventDay = utcDay(events.at);

  const [total, new7, newPrev, active7, done7, donePrev, withPasskey, signups, completions, levels, recent] = await Promise.all([
    db.select({ n: count() }).from(users).where(isLearner),
    db.select({ n: count() }).from(users).where(and(isLearner, gte(users.createdAt, d7))),
    db.select({ n: count() }).from(users).where(and(isLearner, gte(users.createdAt, d14), lt(users.createdAt, d7))),
    db.select({ n: count() }).from(users).where(and(isLearner, gte(users.lastSeenAt, d7))),
    db.select({ n: distinctCompletions }).from(events).where(and(complete, gte(events.at, d7))),
    db.select({ n: distinctCompletions }).from(events).where(and(complete, gte(events.at, d14), lt(events.at, d7))),
    db
      .select({ n: sql<number>`count(distinct ${passkeys.userId})`.mapWith(Number) })
      .from(passkeys)
      .innerJoin(users, eq(users.id, passkeys.userId))
      .where(isLearner),
    db.select({ day: signupDay, n: count() }).from(users).where(and(isLearner, gte(users.createdAt, since30))).groupBy(signupDay),
    db.select({ day: eventDay, n: distinctCompletions }).from(events).where(and(complete, gte(events.at, since30))).groupBy(eventDay),
    db.select({ level: users.level, n: count() }).from(users).where(isLearner).groupBy(users.level),
    db
      .select({ id: users.id, email: users.email, level: users.level, createdAt: users.createdAt })
      .from(users)
      .where(isLearner)
      .orderBy(desc(users.createdAt))
      .limit(6),
  ]);

  const learners = first(total);
  const levelCount = (l: string | null) => Number(levels.find((r) => r.level === l)?.n ?? 0);
  return {
    learners,
    new7: first(new7),
    newPrev: first(newPrev),
    active7: first(active7),
    done7: first(done7),
    donePrev: first(donePrev),
    withPasskey: first(withPasskey),
    signups: fillDays(signups, 30, now),
    completions: fillDays(completions, 30, now),
    levels: {
      explorer: levelCount("explorer"),
      builder: levelCount("builder"),
      researcher: levelCount("researcher"),
      unset: learners - levelCount("explorer") - levelCount("builder") - levelCount("researcher"),
    },
    recent,
  };
}

/* ───────────── content funnels ───────────── */

/** Steps with fewer learners than this are too noisy to call a drop "the weak step". */
export const MIN_LEARNERS_FOR_DROP = 5;

export interface StepStat {
  index: number;
  title: string;
  learners: number;
}

export interface Drop {
  /** step index the learners were on */
  from: number;
  /** next step index, or "done" for the step before completing */
  to: number | "done";
  lost: number;
  /** lost / learners on `from` */
  share: number;
}

export interface LessonFunnel {
  id: string;
  slug: string;
  title: string;
  kind: LessonKind;
  written: boolean;
  steps: StepStat[];
  started: number;
  completed: number;
  rate: number | null;
  weak: Drop | null;
}

export interface ChapterFunnel {
  chapter: ChapterMeta;
  lessons: LessonFunnel[];
}

/** The biggest single-step drop, as a share of the learners who reached the earlier step. */
export function biggestDrop(steps: StepStat[], completed: number): Drop | null {
  const stages = [...steps.map((s) => s.learners), completed];
  let best: Drop | null = null;
  for (let i = 1; i < stages.length; i++) {
    const prev = stages[i - 1];
    if (prev < MIN_LEARNERS_FOR_DROP) continue;
    const lost = Math.max(0, prev - stages[i]);
    const share = lost / prev;
    if (lost > 0 && (!best || share > best.share || (share === best.share && lost > best.lost))) {
      best = { from: i - 1, to: i < steps.length ? i : "done", lost, share };
    }
  }
  return best;
}

export async function getContentFunnels(since?: Date): Promise<ChapterFunnel[]> {
  const db = await getDb();
  const window = since ? gte(events.at, since) : undefined;
  const [views, dones] = await Promise.all([
    db
      .select({ lessonId: events.lessonId, step: events.step, n: distinctActors })
      .from(events)
      .where(and(eq(events.kind, "step_view"), window))
      .groupBy(events.lessonId, events.step),
    db
      .select({ lessonId: events.lessonId, n: distinctActors })
      .from(events)
      .where(and(eq(events.kind, "lesson_complete"), window))
      .groupBy(events.lessonId),
  ]);

  const viewsBy = new Map<string, Map<number, number>>();
  for (const r of views) {
    if (!viewsBy.has(r.lessonId)) viewsBy.set(r.lessonId, new Map());
    viewsBy.get(r.lessonId)!.set(r.step, r.n);
  }
  const doneBy = new Map(dones.map((r) => [r.lessonId, r.n]));

  return CHAPTERS.map((chapter) => ({
    chapter,
    lessons: chapter.lessons.map((lesson) => {
      const id = lessonId(chapter.slug, lesson.slug);
      const titles = lessonStepTitles(chapter.slug, lesson.slug);
      const counts = viewsBy.get(id) ?? new Map<number, number>();
      const maxStep = Math.max(-1, ...[...counts.keys()].filter((k) => k >= 0 && k < 200));
      const n = Math.max(titles?.length ?? 0, maxStep + 1);
      const steps = Array.from({ length: n }, (_, i) => ({ index: i, title: titles?.[i] ?? "", learners: counts.get(i) ?? 0 }));
      const started = steps[0]?.learners ?? 0;
      const completed = doneBy.get(id) ?? 0;
      return {
        id,
        slug: lesson.slug,
        title: lesson.title,
        kind: lesson.kind,
        written: titles !== null,
        steps,
        started,
        completed,
        rate: started ? completed / started : null,
        weak: biggestDrop(steps, completed),
      };
    }),
  }));
}

/* ───────────── learners ───────────── */

export type LearnerSort = "joined" | "seen" | "completed";
export const LEARNERS_PAGE_SIZE = 25;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");
/**
 * Correlated counts, written out by hand: Drizzle drops table qualifiers inside single-table
 * selects, which would make `user_id = id` bind to the inner table.
 */
const perUser = (table: PgTable) =>
  sql<number>`(select count(*) from ${sql.raw(`"${getTableName(table)}"`)} x where x."user_id" = ${sql.raw(`"${getTableName(users)}"."id"`)})`.mapWith(Number);
const completedCount = perUser(progress);
const passkeyCount = perUser(passkeys);

export async function getLearners({ q, page, sort }: { q: string; page: number; sort: LearnerSort }) {
  const db = await getDb();
  const term = q.trim().slice(0, 200);
  const where = term ? or(ilike(users.email, `%${escapeLike(term)}%`), ilike(users.name, `%${escapeLike(term)}%`)) : undefined;
  const order =
    sort === "seen"
      ? [sql`${users.lastSeenAt} desc nulls last`, desc(users.createdAt)]
      : sort === "completed"
        ? [desc(completedCount), desc(users.createdAt)]
        : [desc(users.createdAt)];

  const [rows, total] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        level: users.level,
        role: users.role,
        createdAt: users.createdAt,
        lastSeenAt: users.lastSeenAt,
        completed: completedCount,
        passkeys: passkeyCount,
      })
      .from(users)
      .where(where)
      .orderBy(...order, asc(users.id))
      .limit(LEARNERS_PAGE_SIZE)
      .offset((page - 1) * LEARNERS_PAGE_SIZE),
    db.select({ n: count() }).from(users).where(where),
  ]);
  return { rows, total: first(total) };
}

export async function getLearner(id: string) {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) return null;

  const [sess, keys, done, state, recent, reached, mail] = await Promise.all([
    db
      .select({
        id: sessions.id,
        createdAt: sessions.createdAt,
        expiresAt: sessions.expiresAt,
        lastSeenAt: sessions.lastSeenAt,
        userAgent: sessions.userAgent,
        method: sessions.method,
      })
      .from(sessions)
      .where(eq(sessions.userId, id))
      .orderBy(desc(sessions.lastSeenAt)),
    db
      .select({
        id: passkeys.id,
        name: passkeys.name,
        deviceType: passkeys.deviceType,
        backedUp: passkeys.backedUp,
        transports: passkeys.transports,
        createdAt: passkeys.createdAt,
        lastUsedAt: passkeys.lastUsedAt,
      })
      .from(passkeys)
      .where(eq(passkeys.userId, id))
      .orderBy(desc(passkeys.createdAt)),
    db.select({ lessonId: progress.lessonId, completedAt: progress.completedAt }).from(progress).where(eq(progress.userId, id)),
    db.select({ last: learnerState.last }).from(learnerState).where(eq(learnerState.userId, id)).limit(1),
    db
      .select({ id: events.id, lessonId: events.lessonId, step: events.step, kind: events.kind, at: events.at })
      .from(events)
      .where(eq(events.userId, id))
      .orderBy(desc(events.at), desc(events.id))
      .limit(40),
    db
      .select({ lessonId: events.lessonId, maxStep: sql<number>`max(${events.step})`.mapWith(Number) })
      .from(events)
      .where(and(eq(events.userId, id), eq(events.kind, "step_view")))
      .groupBy(events.lessonId),
    db
      .select({ id: emails.id, template: emails.template, subject: emails.subject, status: emails.status, error: emails.error, createdAt: emails.createdAt, ...deliveryCols })
      .from(emails)
      .where(or(eq(emails.userId, id), eq(emails.to, user.email)))
      .orderBy(desc(emails.createdAt))
      .limit(50),
  ]);

  return {
    user,
    sessions: sess,
    passkeys: keys,
    completed: new Map(done.map((d) => [d.lessonId, d.completedAt])),
    reached: new Map(reached.map((r) => [r.lessonId, r.maxStep])),
    last: state[0]?.last ?? null,
    events: recent,
    emails: mail,
  };
}

/* ───────────── email ───────────── */

/** What Resend's webhooks told us about an email, for the delivery note next to it. */
const deliveryCols = {
  deliveredAt: emails.deliveredAt,
  openedAt: emails.openedAt,
  clickedAt: emails.clickedAt,
  bouncedAt: emails.bouncedAt,
  complainedAt: emails.complainedAt,
};

export const EMAIL_PAGE_SIZE = 30;

export async function getEmailLog({ status, template, page }: { status?: string; template?: string; page: number }) {
  const db = await getDb();
  const where = and(status ? eq(emails.status, status) : undefined, template ? eq(emails.template, template) : undefined);
  const since30 = new Date(Date.now() - 30 * DAY);
  const [rows, total, byStatus] = await Promise.all([
    db
      .select({
        id: emails.id,
        userId: emails.userId,
        to: emails.to,
        template: emails.template,
        subject: emails.subject,
        status: emails.status,
        error: emails.error,
        createdAt: emails.createdAt,
        ...deliveryCols,
      })
      .from(emails)
      .where(where)
      .orderBy(desc(emails.createdAt), asc(emails.id))
      .limit(EMAIL_PAGE_SIZE)
      .offset((page - 1) * EMAIL_PAGE_SIZE),
    db.select({ n: count() }).from(emails).where(where),
    db.select({ status: emails.status, n: count() }).from(emails).where(gte(emails.createdAt, since30)).groupBy(emails.status),
  ]);
  const s = (k: string) => Number(byStatus.find((r) => r.status === k)?.n ?? 0);
  return { rows, total: first(total), last30: { sent: s("sent"), logged: s("logged"), failed: s("failed") } };
}

/* ───────────── system ───────────── */

export type EnvNeed = "required" | "recommended" | "optional";
export interface EnvCheck {
  key: string;
  need: EnvNeed;
  ok: boolean;
  /** short label for the status pill */
  pill: string;
  /** what the current state means; never the value */
  state: string;
  purpose: string;
}

const isSet = (k: string) => Boolean(process.env[k]?.trim());

export function getEnvChecks(): EnvCheck[] {
  const secretLen = process.env.AUTH_SECRET?.length ?? 0;
  const db = databaseKind();
  return [
    {
      key: "DATABASE_URL",
      need: "required",
      ok: isSet("DATABASE_URL") && db === "postgres",
      pill: !isSet("DATABASE_URL") ? "not set" : db === "postgres" ? "Postgres" : "PGlite",
      state: !isSet("DATABASE_URL") ? "Not set (embedded PGlite in .data/pglite)" : db === "postgres" ? "Set · Postgres" : "Set · PGlite (embedded)",
      purpose: "Where accounts, progress and events live. Production needs Postgres.",
    },
    {
      key: "AUTH_SECRET",
      need: "required",
      ok: secretLen >= 32,
      pill: !secretLen ? "not set" : secretLen < 32 ? "too short" : "set",
      state: !secretLen ? "Not set (using the dev-only secret)" : secretLen < 32 ? "Set, but shorter than 32 characters" : "Set · 32+ characters",
      purpose: "Signs sign-in codes and unsubscribe links.",
    },
    {
      key: "NEXT_PUBLIC_SITE_URL",
      need: "required",
      ok: isSet("NEXT_PUBLIC_SITE_URL"),
      pill: isSet("NEXT_PUBLIC_SITE_URL") ? "set" : "not set",
      state: isSet("NEXT_PUBLIC_SITE_URL") ? "Set" : "Not set (falls back to the request host)",
      purpose: "Links in emails and the passkey origin.",
    },
    {
      key: "RESEND_API_KEY",
      need: "recommended",
      ok: isSet("RESEND_API_KEY"),
      pill: isSet("RESEND_API_KEY") ? "set" : "not set",
      state: isSet("RESEND_API_KEY") ? "Set · emails go out through Resend" : "Not set · emails are only logged",
      purpose: "Sends email. Without it nobody receives sign-in codes.",
    },
    {
      key: "EMAIL_FROM",
      need: "optional",
      ok: isSet("EMAIL_FROM"),
      pill: isSet("EMAIL_FROM") ? "set" : "not set",
      state: isSet("EMAIL_FROM") ? "Set" : "Not set (default sender)",
      purpose: "The From: line. Must be a domain verified in Resend.",
    },
    {
      key: "CRON_SECRET",
      need: "recommended",
      ok: isSet("CRON_SECRET"),
      pill: isSet("CRON_SECRET") ? "set" : "not set",
      state: isSet("CRON_SECRET") ? "Set" : "Not set",
      purpose: "Lets Vercel Cron (or an external scheduler) call /api/cron/tick, which sends reminders, plans and campaigns.",
    },
    {
      key: "RESEND_WEBHOOK_SECRET",
      need: "recommended",
      ok: isSet("RESEND_WEBHOOK_SECRET"),
      pill: isSet("RESEND_WEBHOOK_SECRET") ? "set" : "not set",
      state: isSet("RESEND_WEBHOOK_SECRET") ? "Set · delivery events are recorded" : "Not set · no delivery, open, bounce or spam data",
      purpose: "Verifies Resend webhooks at /api/webhooks/resend. Bounces and spam reports suppress the address.",
    },
    {
      key: "EMAIL_TICK_ON_TRAFFIC",
      need: "optional",
      ok: env.tickOnTraffic || isSet("CRON_SECRET"),
      pill: env.tickOnTraffic ? "on" : "off",
      state: env.tickOnTraffic
        ? isSet("EMAIL_TICK_ON_TRAFFIC")
          ? "On"
          : "Not set · on (default)"
        : isSet("CRON_SECRET")
          ? "Off · the cron runs the scheduler"
          : "Off, and no CRON_SECRET: nothing runs the scheduler",
      purpose: "Lets page loads run the email scheduler, at most once a minute. Set to 0 to rely on the cron alone.",
    },
    {
      key: "ADMIN_EMAILS",
      need: "recommended",
      ok: env.adminEmails.length > 0,
      pill: env.adminEmails.length ? "set" : "not set",
      state: env.adminEmails.length ? "Set" : "Not set",
      purpose: "Who gets the admin role when they sign in.",
    },
  ];
}

const drizzleMeta = pgSchema("drizzle");
const migrationsTable = drizzleMeta.table("__drizzle_migrations", {
  id: serial("id").primaryKey(),
  hash: text("hash").notNull(),
  createdAt: bigint("created_at", { mode: "number" }),
});

interface Journal {
  entries: { idx: number; when: number; tag: string }[];
}

function readJournal(): Journal["entries"] {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "drizzle", "meta", "_journal.json"), "utf8");
    return (JSON.parse(raw) as Journal).entries ?? [];
  } catch {
    return [];
  }
}

export async function getSystem() {
  const db = await getDb();
  const tables: PgTable[] = [
    schema.users,
    schema.passkeys,
    schema.sessions,
    schema.authCodes,
    schema.challenges,
    schema.qrLogins,
    schema.progress,
    schema.learnerState,
    schema.codeSaves,
    schema.events,
    schema.emails,
    schema.emailQueue,
    schema.campaigns,
    schema.notifications,
    schema.rateLimits,
  ];
  const counts = await Promise.all(
    tables.map(async (t) => ({ name: getTableName(t), rows: first(await db.select({ n: count() }).from(t)) })),
  );

  const journal = readJournal();
  let applied: { hash: string; createdAt: number | null }[] | null = null;
  try {
    applied = await db.select({ hash: migrationsTable.hash, createdAt: migrationsTable.createdAt }).from(migrationsTable).orderBy(desc(migrationsTable.createdAt));
  } catch {
    applied = null;
  }
  const latest = applied?.[0];
  const latestTag = latest ? (journal.find((e) => e.when === latest.createdAt)?.tag ?? null) : null;
  const appliedWhens = new Set((applied ?? []).map((a) => a.createdAt));
  const pending = applied ? journal.filter((e) => !appliedWhens.has(e.when)).map((e) => e.tag) : [];

  return {
    counts,
    migrations: {
      readable: applied !== null,
      applied: applied?.length ?? 0,
      inRepo: journal.length,
      latestTag,
      latestAt: latest?.createdAt ? new Date(latest.createdAt) : null,
      pending,
    },
  };
}
