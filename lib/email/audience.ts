import "server-only";
import { and, gte, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { Audience } from "@/lib/db/schema";
import { CHAPTERS, lessonId } from "@/content/curriculum";

/**
 * Who a campaign goes to. Always: verified, not suppressed, and hasn't turned off the
 * campaign's category. Every audience field narrows it further.
 * (Raw SQL here names tables explicitly: Drizzle drops table names inside sql`` in
 * single-table selects, which would silently mis-correlate subqueries.)
 */
export function audienceWhere(a: Audience, category: string, channel: "email" | "app" = "email"): SQL {
  const now = Date.now();
  const day = 86_400_000;
  const conds: (SQL | undefined)[] =
    channel === "email"
      ? [sql`"users"."email_verified_at" is not null`, isNull(schema.users.emailSuppressedAt), sql`coalesce(("users"."email_prefs"->>${category})::boolean, true)`]
      : // The bell: a bounced address doesn't matter, only the in-app switch for this category.
        [category === "transactional" ? undefined : sql`coalesce(("users"."app_prefs"->>${category})::boolean, true)`];
  if (a.levels?.length) {
    const named = a.levels.filter((l) => l !== "unset");
    const parts: SQL[] = [];
    if (named.length) parts.push(inArray(schema.users.level, named));
    if (a.levels.includes("unset")) parts.push(isNull(schema.users.level));
    conds.push(or(...parts));
  }
  if (a.activeWithinDays) conds.push(gte(schema.users.lastSeenAt, new Date(now - a.activeWithinDays * day)));
  if (a.inactiveForDays) conds.push(or(lt(schema.users.lastSeenAt, new Date(now - a.inactiveForDays * day)), isNull(schema.users.lastSeenAt)));
  if (a.joinedWithinDays) conds.push(gte(schema.users.createdAt, new Date(now - a.joinedWithinDays * day)));
  if (a.finishedChapter && CHAPTERS.some((c) => c.slug === a.finishedChapter))
    conds.push(sql`exists (select 1 from "progress" where "progress"."user_id" = "users"."id" and "progress"."lesson_id" = ${lessonId(a.finishedChapter, "project")})`);
  if (a.notStarted) conds.push(sql`not exists (select 1 from "progress" where "progress"."user_id" = "users"."id")`);
  return and(...conds)!;
}

export async function audienceCount(a: Audience, category: string, channel: "email" | "app" = "email") {
  const db = await getDb();
  const [r] = await db.select({ n: sql<number>`count(*)` }).from(schema.users).where(audienceWhere(a, category, channel));
  return Number(r?.n ?? 0);
}

/** How many a campaign reaches on each of its channels. */
export async function campaignReach(c: { audience: Audience; category: string; channels?: string[] | null }) {
  const ch = c.channels?.length ? c.channels : ["email"];
  return {
    email: ch.includes("email") ? await audienceCount(c.audience, c.category, "email") : 0,
    app: ch.includes("app") ? await audienceCount(c.audience, c.category, "app") : 0,
  };
}

export async function audienceMembers(a: Audience, category: string) {
  const db = await getDb();
  return db
    .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name })
    .from(schema.users)
    .where(audienceWhere(a, category));
}

export async function appAudienceMembers(a: Audience, category: string) {
  const db = await getDb();
  return db
    .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name, level: schema.users.level })
    .from(schema.users)
    .where(audienceWhere(a, category, "app"));
}

export const AUDIENCE_ALL: Audience = {};
