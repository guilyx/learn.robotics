import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/server/env";

/**
 * Resend delivery events (signed with Svix). Set RESEND_WEBHOOK_SECRET to the endpoint's
 * signing secret and subscribe to email.delivered, email.bounced, email.complained,
 * email.opened and email.clicked. Hard bounces and spam complaints suppress the address
 * for everything except sign-in codes.
 */
function verify(raw: string, headers: Headers) {
  const id = headers.get("svix-id");
  const ts = headers.get("svix-timestamp");
  const sigs = headers.get("svix-signature");
  if (!env.resendWebhookSecret || !id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 5 * 60) return false;
  const key = Buffer.from(env.resendWebhookSecret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest();
  return sigs.split(" ").some((part) => {
    const [, sig] = part.split(",");
    if (!sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

type ResendEvent = {
  type: string;
  created_at?: string;
  data: { email_id?: string; to?: string[]; bounce?: { type?: string; message?: string } };
};

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verify(raw, req.headers)) return NextResponse.json({ error: "Bad signature." }, { status: 401 });
  const event = JSON.parse(raw) as ResendEvent;
  const providerId = event.data?.email_id;
  if (!providerId) return NextResponse.json({ ok: true });
  const at = event.created_at ? new Date(event.created_at) : new Date();
  const db = await getDb();
  const [mail] = await db.select().from(schema.emails).where(eq(schema.emails.providerId, providerId)).limit(1);
  if (!mail) return NextResponse.json({ ok: true, unknown: true });

  const col = {
    "email.delivered": "deliveredAt",
    "email.opened": "openedAt",
    "email.clicked": "clickedAt",
    "email.bounced": "bouncedAt",
    "email.complained": "complainedAt",
  }[event.type] as keyof typeof schema.emails.$inferInsert | undefined;
  if (col && !mail[col as keyof typeof mail]) await db.update(schema.emails).set({ [col]: at }).where(eq(schema.emails.id, mail.id));

  const transient = (event.data.bounce?.type ?? "").toLowerCase() === "transient";
  if ((event.type === "email.bounced" && !transient) || event.type === "email.complained") {
    const reason = event.type === "email.complained" ? "marked as spam" : `bounced${event.data.bounce?.message ? `: ${event.data.bounce.message.slice(0, 120)}` : ""}`;
    if (mail.userId)
      await db.update(schema.users).set({ emailSuppressedAt: at, emailSuppressedReason: reason }).where(eq(schema.users.id, mail.userId));
  }
  return NextResponse.json({ ok: true });
}
