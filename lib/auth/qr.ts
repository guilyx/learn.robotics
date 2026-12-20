import "server-only";
import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/server/env";
import { ApiError } from "@/lib/server/api";
import { sendEmail } from "@/lib/email/send";
import { notify } from "@/lib/notifications";
import { newSignIn } from "@/lib/email/templates";
import { pairCode, randomToken, safeEqual, sha256 } from "./crypto";
import { rateLimit } from "./rate-limit";
import { clientIp, requestOrigin, userAgent } from "./request";
import { createSession } from "./session";

/**
 * "Scan to sign in"
 *  1. A signed-out desktop calls startQr(): it gets an id (shown as a QR code) and keeps a
 *     secret in an httpOnly cookie. Both screens show the same short pairing code.
 *  2. A signed-in phone opens /auth/qr/<id>, checks the pairing code and approves with its passkey.
 *  3. The desktop polls qrStatus(); only the browser holding the secret can claim the session.
 * Requests expire after 2 minutes and every step is single use.
 */

const QR_COOKIE = "learnrobotics_qr";
const TTL_MS = 2 * 60 * 1000;

export async function startQr() {
  await rateLimit(`qr-start:${await clientIp()}`, 30, 60 * 60);
  const db = await getDb();
  const id = randomToken(12);
  const secret = randomToken(32);
  const expiresAt = new Date(Date.now() + TTL_MS);
  const code = pairCode();
  await db.insert(schema.qrLogins).values({
    id,
    secretHash: sha256(secret),
    pairCode: code,
    desktopAgent: await userAgent(),
    expiresAt,
  });
  (await cookies()).set(QR_COOKIE, `${id}.${secret}`, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: "strict",
    path: "/api/auth/qr",
    expires: new Date(expiresAt.getTime() + 30_000),
  });
  return { id, pairCode: code, url: `${await requestOrigin()}/auth/qr/${id}`, expiresAt: expiresAt.toISOString() };
}

/** Desktop polling. Claims the session once a phone has approved. */
export async function qrStatus() {
  const jar = await cookies();
  const raw = jar.get(QR_COOKIE)?.value ?? "";
  const [id, secret] = raw.split(".");
  if (!id || !secret) return { status: "missing" as const };
  const db = await getDb();
  const [row] = await db.select().from(schema.qrLogins).where(eq(schema.qrLogins.id, id)).limit(1);
  if (!row || !safeEqual(row.secretHash, sha256(secret))) return { status: "missing" as const };
  if (row.status === "denied") return { status: "denied" as const };
  if (row.status === "pending" && row.expiresAt < new Date()) return { status: "expired" as const };
  if (row.status !== "approved" || !row.userId) return { status: row.status as "pending" | "claimed" };

  const claimed = await db
    .update(schema.qrLogins)
    .set({ status: "claimed", claimedAt: new Date() })
    .where(and(eq(schema.qrLogins.id, id), eq(schema.qrLogins.status, "approved")))
    .returning();
  if (!claimed.length) return { status: "claimed" as const };
  await createSession(row.userId, "qr");
  jar.delete({ name: QR_COOKIE, path: "/api/auth/qr" });

  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, row.userId)).limit(1);
  if (user) {
    const origin = await requestOrigin();
    await sendEmail({
      to: user.email,
      userId: user.id,
      template: "newSignIn",
      email: newSignIn({
        agent: row.desktopAgent ?? "a new device",
        method: "your phone (QR code)",
        when: new Date().toUTCString(),
        accountUrl: `${origin}/account`,
      }),
    });
    await notify({
      userId: user.id,
      kind: "sign_in",
      category: "transactional",
      title: "New sign-in with your phone",
      body: `${row.desktopAgent ?? "A new device"} is now signed in. Not you? Sign it out from your account.`,
      href: "/account#devices",
      dedupeKey: `app:sign_in:${row.id}`,
    });
  }
  return { status: "signed-in" as const };
}

/** What the phone sees before approving. */
export async function qrForApproval(id: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.qrLogins)
    .where(and(eq(schema.qrLogins.id, id), eq(schema.qrLogins.status, "pending"), gt(schema.qrLogins.expiresAt, new Date())))
    .limit(1);
  return row ? { id: row.id, pairCode: row.pairCode, desktopAgent: row.desktopAgent, expiresAt: row.expiresAt } : null;
}

export async function decideQr(id: string, userId: string, decision: "approve" | "deny") {
  const db = await getDb();
  const updated = await db
    .update(schema.qrLogins)
    .set(decision === "approve" ? { status: "approved", userId, approvedAt: new Date() } : { status: "denied" })
    .where(and(eq(schema.qrLogins.id, id), eq(schema.qrLogins.status, "pending"), gt(schema.qrLogins.expiresAt, new Date())))
    .returning();
  if (!updated.length) throw new ApiError(410, "This sign-in request has expired. Make a new QR code on the other device.");
}
