import { json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { newId } from "@/lib/auth/crypto";
import { getDb, schema } from "@/lib/db";
import { campaignInput, parseBody, toAudience } from "@/lib/admin/email";

/** Create a draft. Every field is optional; the composer saves whatever is there. */
export const POST = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireAdmin();
  const input = await parseBody(req, campaignInput.partial());
  const db = await getDb();
  const id = newId();
  await db.insert(schema.campaigns).values({
    id,
    name: input.name || "Untitled campaign",
    subject: input.subject ?? "",
    preheader: input.preheader ?? "",
    body: input.body ?? "",
    category: input.category ?? "news",
    channels: input.channels ?? ["email"],
    audience: input.audience ? toAudience(input.audience) : {},
    status: "draft",
    createdBy: user.id,
  });
  return json({ ok: true, id }, { status: 201 });
});
