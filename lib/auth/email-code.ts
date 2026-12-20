import "server-only";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { ApiError } from "@/lib/server/api";
import { sendEmail } from "@/lib/email/send";
import { notify } from "@/lib/notifications";
import { signInCode, welcome } from "@/lib/email/templates";
import { hmac, newId, randomToken, safeEqual, sixDigits } from "./crypto";
import { rateLimit } from "./rate-limit";
import { clientIp, requestOrigin } from "./request";
import { createSession } from "./session";
import { normalizeEmail, upsertVerifiedUser } from "./users";

const CODE_TTL_MIN = 10;
const MAX_ATTEMPTS = 5;

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

/** Email a 6-digit code + a one-tap link. Always answers the same way, so it can't be used to probe for accounts. */
export async function startEmailSignIn(rawEmail: string) {
  const email = emailSchema.parse(rawEmail);
  await rateLimit(`email-start:${email}`, 5, 60 * 60);
  await rateLimit(`email-start-ip:${await clientIp()}`, 30, 60 * 60);

  const db = await getDb();
  const code = sixDigits();
  const link = randomToken(32);
  await db.insert(schema.authCodes).values({
    id: newId(),
    email,
    codeHash: hmac(`${email}:${code}`),
    linkHash: hmac(`link:${link}`),
    expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60 * 1000),
  });
  const origin = await requestOrigin();
  const res = await sendEmail({
    to: email,
    template: "signInCode",
    email: signInCode({ code, link: `${origin}/auth/link?t=${link}` }),
  });
  if (res.status === "failed") throw new ApiError(502, "We couldn't send the email. Please try again in a moment.");
}

async function finishSignIn(email: string) {
  const { user, isNew } = await upsertVerifiedUser(email);
  await createSession(user.id, "email");
  if (isNew) {
    const origin = await requestOrigin();
    await sendEmail({
      to: user.email,
      userId: user.id,
      template: "welcome",
      email: welcome({ learnUrl: `${origin}/learn`, accountUrl: `${origin}/account` }),
    });
    await notify({
      userId: user.id,
      kind: "welcome",
      category: "transactional",
      title: "Welcome to learn.robotics",
      body: "Pick the days and time that suit you, and we'll lay out your path to an autonomous robot.",
      href: "/plan",
      dedupeKey: `app:welcome:${user.id}`,
    });
  }
  return { user, isNew };
}

export async function verifyEmailCode(rawEmail: string, rawCode: string) {
  const email = normalizeEmail(rawEmail);
  const code = rawCode.replace(/\D/g, "");
  if (code.length !== 6) throw new ApiError(400, "Enter the 6-digit code from the email.");
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.authCodes)
    .where(and(eq(schema.authCodes.email, email), isNull(schema.authCodes.consumedAt), gt(schema.authCodes.expiresAt, new Date())))
    .orderBy(desc(schema.authCodes.createdAt))
    .limit(1);
  if (!row) throw new ApiError(400, "That code has expired. Ask for a new one.");
  if (row.attempts >= MAX_ATTEMPTS) throw new ApiError(429, "Too many wrong tries. Ask for a new code.");
  if (!safeEqual(row.codeHash, hmac(`${email}:${code}`))) {
    await db.update(schema.authCodes).set({ attempts: row.attempts + 1 }).where(eq(schema.authCodes.id, row.id));
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw new ApiError(400, left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Ask for a new code.");
  }
  const consumed = await db
    .update(schema.authCodes)
    .set({ consumedAt: new Date() })
    .where(and(eq(schema.authCodes.id, row.id), isNull(schema.authCodes.consumedAt)))
    .returning();
  if (!consumed.length) throw new ApiError(400, "That code was already used. Ask for a new one.");
  return finishSignIn(email);
}

export async function verifyEmailLink(token: string) {
  const db = await getDb();
  const consumed = await db
    .update(schema.authCodes)
    .set({ consumedAt: new Date() })
    .where(and(eq(schema.authCodes.linkHash, hmac(`link:${token}`)), isNull(schema.authCodes.consumedAt), gt(schema.authCodes.expiresAt, new Date())))
    .returning();
  if (!consumed.length) return null;
  return finishSignIn(consumed[0].email);
}
