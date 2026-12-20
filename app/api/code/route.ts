import { z } from "zod";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { body, json, route, ApiError } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getDb, schema } from "@/lib/db";

/**
 * Exercise code, synced across a learner's devices.
 *
 *   GET  ?since=<ms>   everything (or what the server received after `since`), resets included
 *   PUT  { items }     upsert; for each key the newest edit wins (by when it was made, not received)
 *
 * The client merges at sign-in, pushes edits a moment after typing stops, and pulls when the
 * tab comes back into view. See lib/code-sync.ts.
 */

export const dynamic = "force-dynamic";

const MAX_KEYS = 2000;
const MAX_CODE = 100_000;
/** Clocks drift: an edit can't claim to be from more than a minute in the future. */
const SKEW_MS = 60_000;

const toItem = (r: typeof schema.codeSaves.$inferSelect) => ({ key: r.key, code: r.deleted ? null : r.code, at: r.updatedAt.getTime() });

export const GET = route(async (req: Request) => {
  const { user } = await requireUser();
  const since = Number(new URL(req.url).searchParams.get("since") ?? "");
  const db = await getDb();
  const now = Date.now();
  const rows = await db
    .select()
    .from(schema.codeSaves)
    .where(and(eq(schema.codeSaves.userId, user.id), Number.isFinite(since) && since > 0 ? gt(schema.codeSaves.syncedAt, new Date(since)) : undefined));
  return json({ items: rows.map(toItem), now }, { headers: { "Cache-Control": "no-store" } });
});

const input = z.object({
  items: z
    .array(
      z.object({
        key: z.string().regex(/^[\w./:-]{1,200}$/, "Bad key."),
        code: z.string().max(MAX_CODE, "That code is too long to save (100,000 characters at most).").nullable(),
        at: z.number().int().positive(),
      }),
    )
    .max(200),
});

export const PUT = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  await rateLimit(`code-sync:${user.id}`, 600, 10 * 60);
  const raw = (await body(req, input)).items;
  // One row per key per statement (Postgres refuses to upsert the same row twice): keep the newest.
  const newest = new Map<string, (typeof raw)[number]>();
  for (const i of raw) if (!newest.has(i.key) || newest.get(i.key)!.at < i.at) newest.set(i.key, i);
  const items = [...newest.values()];
  if (!items.length) return json({ ok: true, applied: 0, now: Date.now() });
  const db = await getDb();

  const [{ n }] = await db.select({ n: count() }).from(schema.codeSaves).where(eq(schema.codeSaves.userId, user.id));
  if (Number(n) + items.length > MAX_KEYS + 200) throw new ApiError(413, "Too much saved code on this account.");

  const now = new Date();
  const rows = await db
    .insert(schema.codeSaves)
    .values(
      items.map((i) => ({
        userId: user.id,
        key: i.key,
        code: i.code ?? "",
        deleted: i.code === null,
        updatedAt: new Date(Math.min(i.at, now.getTime() + SKEW_MS)),
        syncedAt: now,
      })),
    )
    .onConflictDoUpdate({
      target: [schema.codeSaves.userId, schema.codeSaves.key],
      set: { code: sql`excluded.code`, deleted: sql`excluded.deleted`, updatedAt: sql`excluded.updated_at`, syncedAt: sql`excluded.synced_at` },
      // Last write wins: an older edit arriving late doesn't overwrite a newer one.
      setWhere: sql`${schema.codeSaves.updatedAt} < excluded.updated_at`,
    })
    .returning({ key: schema.codeSaves.key });
  return json({ ok: true, applied: rows.length, now: now.getTime() });
});
