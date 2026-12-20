import "server-only";
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, lt, or, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appPrefsOf, type AppPrefs, type EmailCategory } from "@/lib/db/schema";
import { newId } from "@/lib/auth/crypto";
import type { NotificationItem, NotificationKind } from "./meta";

/**
 * In-app notifications (the bell).
 *
 *   notify()        adds one for a learner, if they want that category in the app.
 *                   A dedupeKey makes it idempotent, like the email queue.
 *   list / unread   what the bell shows: newest first, expired ones hidden.
 *   markRead()      by id, or everything.
 *   cleanup()       run by the scheduler: drops old read and expired rows.
 */

const DAY = 86_400_000;
type Row = typeof schema.notifications.$inferSelect;

export type NewNotification = {
  userId: string;
  kind: NotificationKind;
  category: EmailCategory;
  title: string;
  body?: string;
  href?: string | null;
  content?: string | null;
  campaignId?: string | null;
  dedupeKey?: string;
  expiresAt?: Date | null;
  /** id to use (when href has to point at the notification itself) */
  id?: string;
};

/** Does this learner want this category in the app? Transactional (welcome, security) always shows. */
export function wantsApp(prefs: Partial<AppPrefs> | null | undefined, category: string) {
  if (category === "transactional") return true;
  if (!(category in appPrefsOf(prefs))) return false;
  return appPrefsOf(prefs)[category as keyof AppPrefs];
}

/** Add a notification. Pass the learner's appPrefs to have them checked; returns null if skipped or a duplicate. */
export async function notify(n: NewNotification, prefs?: Partial<AppPrefs> | null) {
  if (prefs !== undefined && !wantsApp(prefs, n.category)) return null;
  const db = await getDb();
  const rows = await db
    .insert(schema.notifications)
    .values({
      id: n.id ?? newId(),
      userId: n.userId,
      kind: n.kind,
      category: n.category,
      title: n.title.slice(0, 200),
      body: (n.body ?? "").slice(0, 400),
      href: n.href ?? null,
      content: n.content ?? null,
      campaignId: n.campaignId ?? null,
      dedupeKey: n.dedupeKey ?? null,
      expiresAt: n.expiresAt ?? null,
    })
    .onConflictDoNothing({ target: schema.notifications.dedupeKey })
    .returning();
  return rows[0] ?? null;
}

/** Many at once (campaigns). Duplicates are skipped. Returns how many were added. */
export async function notifyMany(items: NewNotification[]) {
  if (!items.length) return 0;
  const db = await getDb();
  let added = 0;
  for (let i = 0; i < items.length; i += 500) {
    const rows = await db
      .insert(schema.notifications)
      .values(
        items.slice(i, i + 500).map((n) => ({
          id: n.id ?? newId(),
          userId: n.userId,
          kind: n.kind,
          category: n.category,
          title: n.title.slice(0, 200),
          body: (n.body ?? "").slice(0, 400),
          href: n.href ?? null,
          content: n.content ?? null,
          campaignId: n.campaignId ?? null,
          dedupeKey: n.dedupeKey ?? null,
          expiresAt: n.expiresAt ?? null,
        })),
      )
      .onConflictDoNothing({ target: schema.notifications.dedupeKey })
      .returning({ id: schema.notifications.id });
    added += rows.length;
  }
  return added;
}

const live = (userId: string, now: Date): SQL => and(eq(schema.notifications.userId, userId), or(isNull(schema.notifications.expiresAt), gt(schema.notifications.expiresAt, now)))!;

export const toItem = (r: Row): NotificationItem => ({
  id: r.id,
  kind: r.kind as NotificationKind,
  title: r.title,
  body: r.body,
  href: r.href,
  createdAt: r.createdAt.toISOString(),
  readAt: r.readAt?.toISOString() ?? null,
});

export async function listNotifications(userId: string, { limit = 20, before, unread = false }: { limit?: number; before?: Date; unread?: boolean } = {}) {
  const db = await getDb();
  const now = new Date();
  const rows = await db
    .select()
    .from(schema.notifications)
    .where(and(live(userId, now), before ? lt(schema.notifications.createdAt, before) : undefined, unread ? isNull(schema.notifications.readAt) : undefined))
    .orderBy(desc(schema.notifications.createdAt), desc(schema.notifications.id))
    .limit(limit + 1);
  const more = rows.length > limit;
  const items = rows.slice(0, limit).map(toItem);
  return { items, nextBefore: more ? items[items.length - 1]!.createdAt : null };
}

export async function unreadCount(userId: string) {
  const db = await getDb();
  const [r] = await db
    .select({ n: count() })
    .from(schema.notifications)
    .where(and(live(userId, new Date()), isNull(schema.notifications.readAt)));
  return Number(r?.n ?? 0);
}

/** One notification, only if it belongs to this learner. */
export async function getNotification(userId: string, id: string) {
  const db = await getDb();
  const [r] = await db
    .select()
    .from(schema.notifications)
    .where(and(eq(schema.notifications.id, id), eq(schema.notifications.userId, userId)))
    .limit(1);
  return r ?? null;
}

export async function markRead(userId: string, ids: string[] | "all", now = new Date()) {
  const db = await getDb();
  if (ids !== "all" && !ids.length) return 0;
  const rows = await db
    .update(schema.notifications)
    .set({ readAt: now })
    .where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt), ids === "all" ? undefined : inArray(schema.notifications.id, ids.slice(0, 200))))
    .returning({ id: schema.notifications.id });
  return rows.length;
}

/** Keep the table small: read for 90 days, expired for 7, anything older than 180. */
export async function cleanupNotifications(now = new Date()) {
  const db = await getDb();
  const t = now.getTime();
  const rows = await db
    .delete(schema.notifications)
    .where(
      or(
        and(isNotNull(schema.notifications.readAt), lt(schema.notifications.readAt, new Date(t - 90 * DAY))),
        lt(schema.notifications.expiresAt, new Date(t - 7 * DAY)),
        lt(schema.notifications.createdAt, new Date(t - 180 * DAY)),
      ),
    )
    .returning({ id: schema.notifications.id });
  return rows.length;
}
