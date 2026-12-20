import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError } from "@/lib/server/api";

/**
 * Fixed-window rate limit stored in the database (works across serverless instances).
 * Throws 429 when `key` has been hit more than `limit` times in `windowSec`.
 */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const db = await getDb();
  const now = new Date();
  const [row] = await db
    .insert(schema.rateLimits)
    .values({ key, windowStart: now, count: 1 })
    .onConflictDoUpdate({
      target: schema.rateLimits.key,
      set: {
        count: sql`case when ${schema.rateLimits.windowStart} < ${new Date(now.getTime() - windowSec * 1000)} then 1 else ${schema.rateLimits.count} + 1 end`,
        windowStart: sql`case when ${schema.rateLimits.windowStart} < ${new Date(now.getTime() - windowSec * 1000)} then ${now} else ${schema.rateLimits.windowStart} end`,
      },
    })
    .returning();
  if (row.count > limit) {
    const retry = Math.max(1, Math.ceil((row.windowStart.getTime() + windowSec * 1000 - now.getTime()) / 1000));
    throw new ApiError(429, `Too many attempts. Try again in ${retry < 90 ? `${retry} seconds` : `${Math.ceil(retry / 60)} minutes`}.`);
  }
}

export async function clearRateLimit(key: string) {
  const db = await getDb();
  await db.delete(schema.rateLimits).where(eq(schema.rateLimits.key, key));
}
