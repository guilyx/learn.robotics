import "server-only";
import { and, eq, inArray, lt, lte, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { prefsOf, type EmailCategory as Category } from "@/lib/db/schema";
import { newId } from "@/lib/auth/crypto";
import { fillVars, renderMarkdown } from "./markdown";
import { ALL_LESSONS, type Level } from "@/content/curriculum";
import { remainingLessons } from "@/lib/plan";
import { sendEmail, unsubscribeUrl, type EmailCategory } from "./send";
import { TEMPLATES, type Email, type TemplateName } from "./templates";

/**
 * The outbox.
 *
 *   enqueue()      adds an email for later (or now). A dedupeKey makes it idempotent:
 *                  "reminder:<user>:2026-12-21" can be enqueued by ten ticks and send once.
 *   processQueue() claims what's due, checks the learner still wants that kind of email and
 *                  isn't suppressed (bounced / complained), renders, sends, and retries failures
 *                  with exponential backoff (1, 2, 4, 8 min; gives up after 5 tries).
 *
 * Payloads hold the template's data. URLs that depend on the site's address (plan page,
 * unsubscribe) are added at send time from `origin`.
 */

type QueueRow = typeof schema.emailQueue.$inferSelect;
const MAX_ATTEMPTS = 5;
const STALE_LOCK_MS = 10 * 60 * 1000;

export async function enqueue(item: {
  userId?: string | null;
  to: string;
  template: TemplateName;
  payload?: Record<string, unknown>;
  category: Category;
  sendAt?: Date;
  dedupeKey?: string;
  campaignId?: string | null;
}) {
  const db = await getDb();
  const rows = await db
    .insert(schema.emailQueue)
    .values({
      id: newId(),
      userId: item.userId ?? null,
      to: item.to,
      template: item.template,
      payload: item.payload ?? {},
      category: item.category,
      sendAt: item.sendAt ?? new Date(),
      dedupeKey: item.dedupeKey ?? null,
      campaignId: item.campaignId ?? null,
    })
    .onConflictDoNothing({ target: schema.emailQueue.dedupeKey })
    .returning();
  return rows[0] ?? null;
}

/* ───────────── rendering queued mail ───────────── */

type User = typeof schema.users.$inferSelect;

/** What a queued email's payload holds: the template's arguments minus the URLs added at send time. */
export type Payload<T extends TemplateName> = Omit<Parameters<(typeof TEMPLATES)[T]>[0], "planUrl" | "unsubscribeUrl">;
type Ctx = { origin: string; user: User | null; unsub?: string; completed?: Set<string> };

/** The personal values a campaign can use, for one learner. Shared by email and the in-app copy. */
export function campaignVars({ to, origin, completed = new Set<string>() }: { to: { email: string; name: string | null; level?: string | null }; origin: string; completed?: Set<string> }) {
  const name = to.name?.trim() || "";
  const next = remainingLessons(completed, (to.level as Level | null) ?? null)[0];
  return {
    name: name || "there",
    first_name: name.split(" ")[0] || "there",
    email: to.email,
    site: origin,
    next_lesson: next?.title ?? "the next lesson",
    next_lesson_url: next ? `${origin}${next.href}` : `${origin}/learn`,
    progress: `${completed.size} of ${ALL_LESSONS.length}`,
  };
}

/**
 * Render a campaign for one learner. Shared by the queue and the admin preview, so a preview
 * is exactly what gets sent. Variables work in the subject, preheader and body:
 *   {{name}} {{first_name}} {{email}} {{site}} {{next_lesson}} {{next_lesson_url}} {{progress}}
 */
export function campaignEmail({
  campaign: c,
  to,
  origin,
  completed = new Set<string>(),
  unsubscribeUrl,
}: {
  campaign: { subject: string; preheader: string; body: string; category: string };
  to: { email: string; name: string | null; level?: string | null };
  origin: string;
  completed?: Set<string>;
  unsubscribeUrl?: string;
}) {
  const vars = campaignVars({ to, origin, completed });
  const body = renderMarkdown(c.body, vars);
  return TEMPLATES.campaign({
    subject: fillVars(c.subject, vars),
    preheader: fillVars(c.preheader, vars),
    html: body.html,
    text: body.text,
    unsubscribeUrl,
    category: c.category,
  });
}

const campaignCache = new Map<string, typeof schema.campaigns.$inferSelect | null>();

async function render(row: QueueRow, ctx: Ctx): Promise<Email> {
  const p = row.payload;
  const planUrl = `${ctx.origin}/plan`;
  const unsub = ctx.unsub ?? `${ctx.origin}/account`;
  switch (row.template as TemplateName) {
    case "studyReminder":
      return TEMPLATES.studyReminder({ ...(p as Payload<"studyReminder">), planUrl, unsubscribeUrl: unsub });
    case "studyPlan":
      return TEMPLATES.studyPlan({ ...(p as Payload<"studyPlan">), planUrl, unsubscribeUrl: ctx.unsub });
    case "weeklyDigest":
      return TEMPLATES.weeklyDigest({ ...(p as Payload<"weeklyDigest">), unsubscribeUrl: unsub });
    case "comeBack":
      return TEMPLATES.comeBack({ ...(p as Payload<"comeBack">), unsubscribeUrl: unsub });
    case "chapterComplete":
      return TEMPLATES.chapterComplete({ ...(p as Payload<"chapterComplete">), unsubscribeUrl: unsub });
    case "campaign": {
      const id = row.campaignId ?? "";
      if (!campaignCache.has(id)) {
        const db = await getDb();
        const [c] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, id)).limit(1);
        campaignCache.set(id, c ?? null);
      }
      const c = campaignCache.get(id);
      if (!c) throw new Error("Campaign not found.");
      return campaignEmail({
        campaign: c,
        to: { email: row.to, name: ctx.user?.name ?? null, level: ctx.user?.level },
        origin: ctx.origin,
        completed: ctx.completed,
        unsubscribeUrl: ctx.unsub,
      });
    }
    default:
      throw new Error(`Template "${row.template}" can't be queued.`);
  }
}

/* ───────────── sending ───────────── */

/** Claim what's due (also rescues rows stuck in "sending" by a crashed worker). Race-safe across workers. */
async function claim(now: Date, limit: number) {
  const db = await getDb();
  const due = await db
    .select({ id: schema.emailQueue.id })
    .from(schema.emailQueue)
    .where(
      or(
        and(eq(schema.emailQueue.status, "queued"), lte(schema.emailQueue.sendAt, now)),
        and(eq(schema.emailQueue.status, "sending"), lt(schema.emailQueue.lockedAt, new Date(now.getTime() - STALE_LOCK_MS))),
      ),
    )
    .orderBy(schema.emailQueue.sendAt)
    .limit(limit);
  if (!due.length) return [];
  // The status check in the UPDATE makes this atomic per row: a second worker's update finds it already "sending".
  return db
    .update(schema.emailQueue)
    .set({ status: "sending", lockedAt: now, attempts: sql`${schema.emailQueue.attempts} + 1`, updatedAt: now })
    .where(
      and(
        inArray(
          schema.emailQueue.id,
          due.map((d) => d.id),
        ),
        or(
          eq(schema.emailQueue.status, "queued"),
          and(eq(schema.emailQueue.status, "sending"), lt(schema.emailQueue.lockedAt, new Date(now.getTime() - STALE_LOCK_MS))),
        ),
      ),
    )
    .returning();
}

export type ProcessResult = { sent: number; skipped: number; failed: number; retried: number };

export async function processQueue({ origin, now = new Date(), limit = 100 }: { origin: string; now?: Date; limit?: number }): Promise<ProcessResult> {
  const db = await getDb();
  const out: ProcessResult = { sent: 0, skipped: 0, failed: 0, retried: 0 };
  campaignCache.clear();
  // Claim up to "now" or the real current time, whichever is later: a tick fixes `now` when it
  // starts, and rows it queues a moment later must still go out in the same tick.
  const rows = await claim(new Date(Math.max(now.getTime(), Date.now())), limit);
  if (!rows.length) return out;

  const ids = [...new Set(rows.map((r) => r.userId).filter(Boolean))] as string[];
  const users = ids.length ? await db.select().from(schema.users).where(inArray(schema.users.id, ids)) : [];
  const byId = new Map(users.map((u) => [u.id, u]));
  // Campaign variables like {{next_lesson}} need each recipient's progress: one query for the batch.
  const campaignUsers = [...new Set(rows.filter((r) => r.template === "campaign" && r.userId).map((r) => r.userId!))];
  const done = new Map<string, Set<string>>();
  if (campaignUsers.length) {
    for (const r of await db.select().from(schema.progress).where(inArray(schema.progress.userId, campaignUsers))) {
      if (!done.has(r.userId)) done.set(r.userId, new Set());
      done.get(r.userId)!.add(r.lessonId);
    }
  }

  for (const row of rows) {
    const finish = (patch: Partial<typeof schema.emailQueue.$inferInsert>) =>
      db
        .update(schema.emailQueue)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(schema.emailQueue.id, row.id));
    const user = row.userId ? (byId.get(row.userId) ?? null) : null;
    const optional = row.category !== "transactional";

    // Respect preferences and suppression at send time, not just when queued.
    if (optional) {
      const why = !user
        ? "account no longer exists"
        : user.emailSuppressedAt
          ? `address suppressed (${user.emailSuppressedReason ?? "bounce"})`
          : prefsOf(user.emailPrefs)[row.category as EmailCategory] === false
            ? `learner turned off ${row.category} emails`
            : null;
      if (why) {
        await finish({ status: "skipped", lastError: why });
        out.skipped++;
        continue;
      }
    }

    try {
      const unsub = optional && user ? unsubscribeUrl(origin, user.id, row.category as EmailCategory) : undefined;
      const email = await render(row, { origin, user, unsub, completed: row.userId ? done.get(row.userId) : undefined });
      const res = await sendEmail({
        to: row.to,
        userId: row.userId,
        template: row.template as TemplateName,
        email,
        unsubscribeUrl: unsub,
        category: row.category,
        campaignId: row.campaignId,
      });
      if (res.status === "failed") throw new Error(res.error ?? "Provider refused the email.");
      await finish({ status: "sent", emailId: res.id, lastError: null });
      out.sent++;
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500);
      if (row.attempts >= MAX_ATTEMPTS) {
        await finish({ status: "failed", lastError: msg });
        out.failed++;
      } else {
        const backoff = 2 ** (row.attempts - 1) * 60_000;
        await finish({ status: "queued", lastError: msg, sendAt: new Date(now.getTime() + backoff), lockedAt: null });
        out.retried++;
      }
    }
  }
  return out;
}

/** Put a failed or skipped email back in the queue (admin "retry"). */
export async function retry(id: string) {
  const db = await getDb();
  const rows = await db
    .update(schema.emailQueue)
    .set({ status: "queued", attempts: 0, lastError: null, sendAt: new Date(), lockedAt: null, updatedAt: new Date() })
    .where(and(eq(schema.emailQueue.id, id), inArray(schema.emailQueue.status, ["failed", "skipped", "cancelled"])))
    .returning();
  return rows.length > 0;
}

export async function cancel(id: string) {
  const db = await getDb();
  const rows = await db
    .update(schema.emailQueue)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(schema.emailQueue.id, id), eq(schema.emailQueue.status, "queued")))
    .returning();
  return rows.length > 0;
}
