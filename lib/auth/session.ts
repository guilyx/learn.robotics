import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { and, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { prefsOf } from "@/lib/db/schema";
import { randomToken, sha256 } from "./crypto";
import { userAgent } from "./request";
import { env } from "@/lib/server/env";
import { ApiError } from "@/lib/server/api";

export const SESSION_COOKIE = "learnrobotics_session";
const DAY = 24 * 60 * 60 * 1000;
const SESSION_DAYS = 30;

export type User = typeof schema.users.$inferSelect;
export type Session = typeof schema.sessions.$inferSelect;

const cookieOpts = (expires: Date) => ({
  httpOnly: true,
  secure: env.isProd,
  sameSite: "lax" as const,
  path: "/",
  expires,
});

/** Create a session for `userId` and set its cookie. */
export async function createSession(userId: string, method: "email" | "passkey" | "qr") {
  const db = await getDb();
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
  await db.insert(schema.sessions).values({ id: sha256(token), userId, expiresAt, userAgent: await userAgent(), method });
  await db.update(schema.users).set({ lastSeenAt: new Date() }).where(eq(schema.users.id, userId));
  (await cookies()).set(SESSION_COOKIE, token, cookieOpts(expiresAt));
  return token;
}

/**
 * The signed-in user, or null. Sessions slide: used within 30 days, they're extended.
 * Cheap enough to call from any server component or route.
 */
export async function getSession(): Promise<{ user: User; session: Session } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .where(and(eq(schema.sessions.id, sha256(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const { sessions: session, users: user } = row;

  // Touch at most once an hour; extend the expiry at most once a day.
  const now = Date.now();
  if (now - session.lastSeenAt.getTime() > 60 * 60 * 1000) {
    const extend = session.expiresAt.getTime() - now < (SESSION_DAYS - 1) * DAY;
    const expiresAt = extend ? new Date(now + SESSION_DAYS * DAY) : session.expiresAt;
    await db.update(schema.sessions).set({ lastSeenAt: new Date(), expiresAt }).where(eq(schema.sessions.id, session.id));
    await db.update(schema.users).set({ lastSeenAt: new Date() }).where(eq(schema.users.id, user.id));
    if (extend) {
      try {
        (await cookies()).set(SESSION_COOKIE, token, cookieOpts(expiresAt));
      } catch {
        /* read-only context (server component render); the cookie refreshes on the next request that can write */
      }
    }
  }
  return { user, session };
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  }
  jar.delete(SESSION_COOKIE);
}

/** For route handlers: the user, or a 401. */
export async function requireUser() {
  const s = await getSession();
  if (!s) throw new ApiError(401, "Please sign in.");
  return s;
}

/** For pages: the user, or a redirect to sign-in that comes back here. */
export async function requireUserPage(next: string) {
  const s = await getSession();
  if (!s) redirect(`/signin?next=${encodeURIComponent(next)}`);
  return s;
}

/**
 * Admin = role "admin" in the database AND, when ADMIN_EMAILS is set, still listed there.
 * So removing an email from ADMIN_EMAILS revokes access on the next request.
 */
export function isAdmin(user: User) {
  return user.role === "admin" && (env.adminEmails.length === 0 || env.adminEmails.includes(user.email));
}

/** For admin pages: non-admins get a plain 404, so the admin area isn't advertised. */
export async function requireAdminPage() {
  const s = await getSession();
  if (!s || !isAdmin(s.user)) notFound();
  return s;
}

export async function requireAdmin() {
  const s = await requireUser();
  if (!isAdmin(s.user)) throw new ApiError(404, "Not found.");
  return s;
}

/** What the browser is allowed to know about the current user. */
export function publicUser(user: User, passkeyCount: number) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    level: user.level,
    role: isAdmin(user) ? "admin" : "learner",
    passkeys: passkeyCount,
    emailPrefs: prefsOf(user.emailPrefs),
  };
}
export type PublicUser = ReturnType<typeof publicUser>;
