import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import type { Audience } from "@/lib/db/schema";
import { CHAPTERS } from "@/content/curriculum";
import { ApiError } from "@/lib/server/api";
import { unsubscribeUrl, type EmailCategory as OptionalCategory } from "@/lib/email/send";
import { campaignEmail } from "@/lib/email/queue";
import { CATEGORIES, QUEUE_STATUSES, cleanAudience, type QueueStatus } from "./email-meta";
import { DAY } from "./format";

const { campaigns, emailQueue, emails, users, rateLimits } = schema;
export type Campaign = typeof campaigns.$inferSelect;

/* ───────────── input ───────────── */

const days = z
  .number({ error: "Days must be a number." })
  .int("Days must be a whole number.")
  .min(1, "Days must be at least 1.")
  .max(3650, "Days can't be more than 3650.");

export const audienceInput = z.object({
  levels: z
    .array(z.enum(["explorer", "builder", "researcher", "unset"]))
    .max(4)
    .nullish(),
  activeWithinDays: days.nullish(),
  inactiveForDays: days.nullish(),
  joinedWithinDays: days.nullish(),
  finishedChapter: z
    .string()
    .refine((s) => CHAPTERS.some((c) => c.slug === s), "That chapter doesn't exist.")
    .nullish(),
  notStarted: z.boolean().nullish(),
});

export const campaignInput = z.object({
  name: z.string().trim().max(120, "Keep the name under 120 characters."),
  subject: z.string().trim().max(200, "Keep the subject under 200 characters."),
  preheader: z.string().trim().max(200, "Keep the preheader under 200 characters."),
  body: z.string().max(20_000, "The body is too long (20,000 characters at most)."),
  category: z.enum(CATEGORIES, { error: "Unknown category." }),
  audience: audienceInput,
  channels: z
    .array(z.enum(["email", "app"]))
    .min(1, "Pick at least one channel: email, in the app, or both.")
    .max(2)
    .transform((c) => [...new Set(c)]),
});
export type CampaignInput = z.infer<typeof campaignInput>;

/** Like body() from lib/server/api, but the first validation message reaches the admin. */
export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    throw new ApiError(400, "Expected a JSON body.");
  }
  const r = schema.safeParse(data);
  if (!r.success) {
    const issue = r.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    throw new ApiError(400, issue ? `${where}${issue.message}` : "Invalid request.");
  }
  return r.data;
}

/** Validated audience → the stored shape. Rejects combinations that can never match anyone. */
export function toAudience(a: z.infer<typeof audienceInput>): Audience {
  if (a.activeWithinDays && a.inactiveForDays) throw new ApiError(400, "Pick either “active” or “away”, not both.");
  if (a.notStarted && a.finishedChapter) throw new ApiError(400, "Pick either “hasn't finished a lesson” or “finished a chapter”, not both.");
  return cleanAudience({
    levels: a.levels ?? undefined,
    activeWithinDays: a.activeWithinDays ?? undefined,
    inactiveForDays: a.inactiveForDays ?? undefined,
    joinedWithinDays: a.joinedWithinDays ?? undefined,
    finishedChapter: a.finishedChapter ?? undefined,
    notStarted: a.notStarted ?? undefined,
  });
}

/** A campaign has to say something before it goes anywhere. */
export function assertSendable(c: { subject: string; body: string }) {
  if (!c.subject.trim()) throw new ApiError(400, "Add a subject first.");
  if (!c.body.trim()) throw new ApiError(400, "Write the message first.");
}

export async function loadCampaign(id: string) {
  const db = await getDb();
  const [c] = await db.select().from(campaigns).where(eq(campaigns.id, id)).limit(1);
  if (!c) throw new ApiError(404, "That campaign doesn't exist (it may have been deleted).");
  return c;
}

/* ───────────── rendering ───────────── */

/**
 * Render a campaign exactly as the queue does (lib/email/queue.ts), for one person.
 * Variables are filled in the body only, like the real send.
 */
export function renderCampaign(
  c: { subject: string; preheader: string; body: string; category: string },
  to: { id: string; email: string; name: string | null; level?: string | null },
  origin: string,
  completed?: Set<string>,
) {
  const unsub = c.category !== "transactional" ? unsubscribeUrl(origin, to.id, c.category as OptionalCategory) : undefined;
  return campaignEmail({ campaign: c, to, origin, completed, unsubscribeUrl: unsub });
}

/* ───────────── shared counts ───────────── */

export type QueueCounts = Record<QueueStatus, number>;
const emptyCounts = (): QueueCounts => Object.fromEntries(QUEUE_STATUSES.map((s) => [s, 0])) as QueueCounts;

export type Funnel = { emails: number; delivered: number; opened: number; clicked: number; bounced: number; complained: number };
const funnelCols = {
  emails: count(),
  delivered: count(emails.deliveredAt),
  opened: count(emails.openedAt),
  clicked: count(emails.clickedAt),
  bounced: count(emails.bouncedAt),
  complained: count(emails.complainedAt),
};
const emptyFunnel = (): Funnel => ({ emails: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0 });
const numbers = <T extends Record<string, unknown>>(r: T) =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Number(v ?? 0)])) as { [K in keyof T]: number };

/* ───────────── campaigns ───────────── */

export async function getCampaigns(status?: string) {
  const db = await getDb();
  const [rows, queue, mail, byStatus] = await Promise.all([
    db
      .select()
      .from(campaigns)
      .where(status ? eq(campaigns.status, status) : undefined)
      .orderBy(desc(campaigns.updatedAt), asc(campaigns.id)),
    db
      .select({ id: emailQueue.campaignId, status: emailQueue.status, n: count() })
      .from(emailQueue)
      .where(isNotNull(emailQueue.campaignId))
      .groupBy(emailQueue.campaignId, emailQueue.status),
    db
      .select({ id: emails.campaignId, ...funnelCols })
      .from(emails)
      .where(isNotNull(emails.campaignId))
      .groupBy(emails.campaignId),
    db.select({ status: campaigns.status, n: count() }).from(campaigns).groupBy(campaigns.status),
  ]);

  const q = new Map<string, QueueCounts>();
  for (const r of queue) {
    if (!r.id) continue;
    if (!q.has(r.id)) q.set(r.id, emptyCounts());
    q.get(r.id)![r.status as QueueStatus] = Number(r.n);
  }
  const f = new Map(mail.map(({ id, ...rest }) => [id, numbers(rest)]));

  return {
    rows: rows.map((c) => ({ ...c, queue: q.get(c.id) ?? emptyCounts(), funnel: f.get(c.id) ?? emptyFunnel() })),
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, Number(r.n)])) as Partial<Record<string, number>>,
  };
}

export async function getCampaign(id: string) {
  const db = await getDb();
  const [c] = await db.select().from(campaigns).where(eq(campaigns.id, id)).limit(1);
  if (!c) return null;
  const mine = eq(emailQueue.campaignId, id);
  const [queue, [mail], skipped, failed, [span]] = await Promise.all([
    db.select({ status: emailQueue.status, n: count() }).from(emailQueue).where(mine).groupBy(emailQueue.status),
    db.select(funnelCols).from(emails).where(eq(emails.campaignId, id)),
    db
      .select({ reason: emailQueue.lastError, n: count() })
      .from(emailQueue)
      .where(and(mine, eq(emailQueue.status, "skipped")))
      .groupBy(emailQueue.lastError)
      .orderBy(desc(count())),
    db
      .select({ reason: emailQueue.lastError, n: count() })
      .from(emailQueue)
      .where(and(mine, eq(emailQueue.status, "failed")))
      .groupBy(emailQueue.lastError)
      .orderBy(desc(count())),
    db
      .select({ first: sql<string | null>`min(${emails.createdAt})`, last: sql<string | null>`max(${emails.createdAt})` })
      .from(emails)
      .where(eq(emails.campaignId, id)),
  ]);
  const counts = emptyCounts();
  for (const r of queue) counts[r.status as QueueStatus] = Number(r.n);
  const [bell] = await db
    .select({ shown: count(), read: sql<number>`count(${schema.notifications.readAt})` })
    .from(schema.notifications)
    .where(eq(schema.notifications.campaignId, id));
  return {
    campaign: c,
    /** in the app: notices created, and how many were opened */
    app: { shown: Number(bell?.shown ?? 0), read: Number(bell?.read ?? 0) },
    queue: counts,
    funnel: mail ? numbers(mail) : emptyFunnel(),
    skipped: skipped.map((r) => ({ reason: r.reason ?? "no reason recorded", n: Number(r.n) })),
    failed: failed.map((r) => ({ reason: r.reason ?? "no error recorded", n: Number(r.n) })),
    firstSentAt: span?.first ? new Date(span.first) : null,
    lastSentAt: span?.last ? new Date(span.last) : null,
  };
}

/* ───────────── queue ───────────── */

export const QUEUE_PAGE_SIZE = 30;

export async function getQueue({
  status,
  category,
  template,
  campaign,
  page,
}: {
  status?: QueueStatus;
  category?: string;
  template?: string;
  campaign?: string;
  page: number;
}) {
  const db = await getDb();
  const where = and(
    status ? eq(emailQueue.status, status) : undefined,
    category ? eq(emailQueue.category, category) : undefined,
    template ? eq(emailQueue.template, template) : undefined,
    campaign ? eq(emailQueue.campaignId, campaign) : undefined,
  );
  // Upcoming mail reads best soonest-first; everything else newest-first.
  const order: SQL[] =
    status === "queued"
      ? [asc(emailQueue.sendAt), asc(emailQueue.id)]
      : status === "sending"
        ? [asc(emailQueue.lockedAt), asc(emailQueue.id)]
        : [desc(emailQueue.updatedAt), asc(emailQueue.id)];
  const [rows, [total], campaignRow] = await Promise.all([
    db
      .select({
        id: emailQueue.id,
        userId: emailQueue.userId,
        to: emailQueue.to,
        template: emailQueue.template,
        category: emailQueue.category,
        status: emailQueue.status,
        sendAt: emailQueue.sendAt,
        attempts: emailQueue.attempts,
        lastError: emailQueue.lastError,
        campaignId: emailQueue.campaignId,
        campaignName: campaigns.name,
        updatedAt: emailQueue.updatedAt,
      })
      .from(emailQueue)
      .leftJoin(campaigns, eq(campaigns.id, emailQueue.campaignId))
      .where(where)
      .orderBy(...order)
      .limit(QUEUE_PAGE_SIZE)
      .offset((page - 1) * QUEUE_PAGE_SIZE),
    db.select({ n: count() }).from(emailQueue).where(where),
    campaign ? db.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(eq(campaigns.id, campaign)).limit(1) : Promise.resolve([]),
  ]);
  return { rows, total: Number(total?.n ?? 0), campaign: campaignRow[0] ?? null };
}

/** What's waiting, right now. */
export async function getBacklog(now = new Date()) {
  const db = await getDb();
  const iso = now.toISOString();
  const [byStatus, [next]] = await Promise.all([
    db
      .select({
        status: emailQueue.status,
        n: count(),
        due: sql<number>`count(*) filter (where ${emailQueue.sendAt} <= ${iso}::timestamptz)`.mapWith(Number),
      })
      .from(emailQueue)
      .groupBy(emailQueue.status),
    db
      .select({ at: sql<string | null>`min(${emailQueue.sendAt})` })
      .from(emailQueue)
      .where(and(eq(emailQueue.status, "queued"), sql`${emailQueue.sendAt} > ${iso}::timestamptz`)),
  ]);
  const counts = emptyCounts();
  let due = 0;
  for (const r of byStatus) {
    counts[r.status as QueueStatus] = Number(r.n);
    if (r.status === "queued") due = Number(r.due);
  }
  return { counts, dueNow: due, later: counts.queued - due, nextAt: next?.at ? new Date(next.at) : null };
}

/** When the scheduler last ran (the lease row it takes on every run that isn't forced, and admin runs). */
export async function getLastTick() {
  const db = await getDb();
  const [row] = await db.select({ at: rateLimits.windowStart, runs: rateLimits.count }).from(rateLimits).where(eq(rateLimits.key, "email:tick")).limit(1);
  return row ? { at: row.at, runs: row.runs } : null;
}

/** Stamp the lease after an admin run, so "last run" includes it (and traffic waits a minute). */
export async function recordTick(now = new Date()) {
  const db = await getDb();
  await db
    .insert(rateLimits)
    .values({ key: "email:tick", windowStart: now, count: 1 })
    .onConflictDoUpdate({ target: rateLimits.key, set: { windowStart: now, count: sql`${rateLimits.count} + 1` } });
}

/**
 * Mark "sending" campaigns as sent once nothing of theirs is waiting. The scheduler does the
 * same at the end of every tick; admin actions that send outside a tick call this afterwards.
 */
export async function finishCampaigns(only?: string) {
  const db = await getDb();
  const sending = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(and(eq(campaigns.status, "sending"), only ? eq(campaigns.id, only) : undefined));
  const done: string[] = [];
  for (const c of sending) {
    const [left] = await db
      .select({ n: count() })
      .from(emailQueue)
      .where(and(eq(emailQueue.campaignId, c.id), inArray(emailQueue.status, ["queued", "sending"])));
    if (Number(left?.n ?? 0) > 0) continue;
    const now = new Date();
    await db
      .update(campaigns)
      .set({ status: "sent", sentAt: now, updatedAt: now })
      .where(and(eq(campaigns.id, c.id), eq(campaigns.status, "sending")));
    done.push(c.id);
  }
  return done;
}

/* ───────────── deliverability ───────────── */

export async function getDeliverability(days = 30, now = new Date()) {
  const db = await getDb();
  const since = new Date(now.getTime() - days * DAY);
  const [[mail], [sup]] = await Promise.all([
    db
      .select({
        sent: sql<number>`count(*) filter (where ${emails.status} = 'sent')`.mapWith(Number),
        delivered: count(emails.deliveredAt),
        opened: count(emails.openedAt),
        clicked: count(emails.clickedAt),
        bounced: count(emails.bouncedAt),
        complained: count(emails.complainedAt),
      })
      .from(emails)
      .where(sql`${emails.createdAt} >= ${since.toISOString()}::timestamptz`),
    db.select({ n: count() }).from(users).where(isNotNull(users.emailSuppressedAt)),
  ]);
  return { ...(mail ? numbers(mail) : { sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0 }), suppressed: Number(sup?.n ?? 0) };
}

/* ───────────── one learner ───────────── */

export async function getLearnerQueue(userId: string) {
  const db = await getDb();
  const cols = {
    id: emailQueue.id,
    template: emailQueue.template,
    category: emailQueue.category,
    status: emailQueue.status,
    sendAt: emailQueue.sendAt,
    attempts: emailQueue.attempts,
    lastError: emailQueue.lastError,
    campaignName: campaigns.name,
    updatedAt: emailQueue.updatedAt,
  };
  const [upcoming, recent] = await Promise.all([
    db
      .select(cols)
      .from(emailQueue)
      .leftJoin(campaigns, eq(campaigns.id, emailQueue.campaignId))
      .where(and(eq(emailQueue.userId, userId), inArray(emailQueue.status, ["queued", "sending"])))
      .orderBy(asc(emailQueue.sendAt))
      .limit(20),
    db
      .select(cols)
      .from(emailQueue)
      .leftJoin(campaigns, eq(campaigns.id, emailQueue.campaignId))
      .where(and(eq(emailQueue.userId, userId), inArray(emailQueue.status, ["sent", "failed", "skipped", "cancelled"])))
      .orderBy(desc(emailQueue.updatedAt))
      .limit(20),
  ]);
  return { upcoming, recent };
}
