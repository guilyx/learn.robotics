import type { Metadata } from "next";
import { and, asc, count, desc, eq, gt } from "drizzle-orm";
import { requireUserPage } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { ALL_LESSONS, type Level } from "@/content/curriculum";
import { AccountView } from "@/components/account/AccountView";
import { appPrefsOf, prefsOf } from "@/lib/db/schema";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const { user, session } = await requireUserPage("/account");
  const db = await getDb();
  const [passkeys, sessions, done] = await Promise.all([
    db.select().from(schema.passkeys).where(eq(schema.passkeys.userId, user.id)).orderBy(asc(schema.passkeys.createdAt)),
    db
      .select()
      .from(schema.sessions)
      .where(and(eq(schema.sessions.userId, user.id), gt(schema.sessions.expiresAt, new Date())))
      .orderBy(desc(schema.sessions.lastSeenAt)),
    db.select({ n: count() }).from(schema.progress).where(eq(schema.progress.userId, user.id)),
  ]);

  return (
    <div className="mx-auto max-w-2xl px-5 pt-12 sm:px-8 sm:pt-16">
      <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">Account</p>
      <h1 className="mt-3 mb-8 text-4xl font-semibold tracking-tight text-ink">
        {user.name ? (
          <>
            Hi, <span className="display text-signal italic">{user.name}</span>
          </>
        ) : (
          <>
            Your <span className="display text-signal italic">account</span>
          </>
        )}
      </h1>
      <AccountView
        data={{
          email: user.email,
          name: user.name,
          level: (user.level as Level | null) ?? null,
          role: user.role,
          createdAt: user.createdAt.toISOString(),
          emailPrefs: prefsOf(user.emailPrefs),
          appPrefs: appPrefsOf(user.appPrefs),
          completed: Number(done[0]?.n ?? 0),
          total: ALL_LESSONS.length,
          passkeys: passkeys.map((p) => ({
            id: p.id,
            name: p.name,
            createdAt: p.createdAt.toISOString(),
            lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
            backedUp: p.backedUp,
          })),
          sessions: sessions.map((s) => ({
            id: s.id,
            device: s.userAgent ?? "Unknown device",
            method: s.method,
            lastSeenAt: s.lastSeenAt.toISOString(),
            current: s.id === session.id,
          })),
        }}
      />
    </div>
  );
}
