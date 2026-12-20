import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { prefsOf, type EmailPrefs } from "@/lib/db/schema";
import { env } from "@/lib/server/env";
import { hmac, newId, safeEqual } from "@/lib/auth/crypto";
import type { Email, TemplateName } from "./templates";

/**
 * Send an email and record it.
 *  - transport "resend": sends through the Resend API (RESEND_API_KEY).
 *  - transport "log":    development; prints to the server console.
 *  - transport "file":   tests; writes JSON to .data/outbox so tests can read codes.
 * Every email is logged in the `emails` table, which the admin dashboard shows.
 */
export async function sendEmail({
  to,
  userId,
  template,
  email,
  unsubscribeUrl,
  category = "transactional",
  campaignId = null,
}: {
  to: string;
  userId?: string | null;
  template: TemplateName;
  email: Email;
  /** for non-transactional mail: adds List-Unsubscribe headers (one-click, RFC 8058) */
  unsubscribeUrl?: string;
  category?: string;
  campaignId?: string | null;
}) {
  const db = await getDb();
  const id = newId();
  let status: "sent" | "logged" | "failed" = "logged";
  let providerId: string | null = null;
  let error: string | null = null;

  if (env.emailTransport === "resend") {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: env.emailFrom,
          to: [to],
          subject: email.subject,
          html: email.html,
          text: email.text,
          headers: unsubscribeUrl
            ? {
                // One-click unsubscribe (RFC 8058) posts to the API; the footer link opens a confirmation page.
                "List-Unsubscribe": `<${unsubscribeUrl.replace("/email/unsubscribe", "/api/email/unsubscribe")}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              }
            : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (res.ok) {
        status = "sent";
        providerId = data.id ?? null;
      } else {
        status = "failed";
        error = data.message ?? `HTTP ${res.status}`;
      }
    } catch (e) {
      status = "failed";
      error = (e as Error).message;
    }
  } else if (env.emailTransport === "file") {
    const dir = process.env.EMAIL_OUTBOX_DIR ?? path.join(process.cwd(), ".data", "outbox");
    await fs.mkdir(dir, { recursive: true });
    // A fake provider id lets tests drive the delivery webhooks end to end.
    providerId = `file_${id}`;
    await fs.writeFile(path.join(dir, `${Date.now()}-${id}.json`), JSON.stringify({ id, providerId, to, template, category, ...email }, null, 2));
  } else {
    console.info(`\n✉️  [email:${template}] to ${to}\n   ${email.subject}\n   ${email.text.split("\n").join("\n   ")}\n`);
  }

  await db
    .insert(schema.emails)
    .values({ id, userId: userId ?? null, to, template, subject: email.subject, status, providerId, error, category, campaignId });
  return { id, status, error };
}

/* ───────────── unsubscribe links ───────────── */

/** Categories a learner can switch off (transactional mail can't be). */
export type EmailCategory = keyof EmailPrefs;
export const OPTIONAL_CATEGORIES: EmailCategory[] = ["progress", "nudges", "news", "reminders", "plan"];

const sign = (userId: string, category: string) => hmac(`unsub:${userId}:${category}`);

export function unsubscribeUrl(origin: string, userId: string, category: EmailCategory) {
  const q = new URLSearchParams({ u: userId, c: category, s: sign(userId, category) });
  return `${origin}/email/unsubscribe?${q}`;
}

export function verifyUnsubscribe(userId: string, category: string, sig: string) {
  return (OPTIONAL_CATEGORIES as string[]).includes(category) && safeEqual(sign(userId, category), sig);
}

export async function unsubscribe(userId: string, category: EmailCategory) {
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!u) return false;
  await db
    .update(schema.users)
    .set({ emailPrefs: { ...prefsOf(u.emailPrefs), [category]: false } })
    .where(eq(schema.users.id, userId));
  return true;
}
