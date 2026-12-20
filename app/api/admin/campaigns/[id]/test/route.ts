import { ApiError, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { emailOrigin } from "@/lib/email/origin";
import { sendEmail } from "@/lib/email/send";
import { assertSendable, campaignInput, loadCampaign, parseBody, renderCampaign } from "@/lib/admin/email";
import { campaignNotification } from "@/lib/email/scheduler";
import { notify } from "@/lib/notifications";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Send one copy to the signed-in admin, with "[Test]" in the subject. Like preview, fields in
 * the body override the stored campaign (and the id "new" works), so what you test is what you see.
 * Sent as transactional mail: it doesn't count towards the campaign's numbers.
 */
export const POST = route(async (req: Request, ctx: Ctx) => {
  await assertSameOrigin();
  const { user } = await requireAdmin();
  const { id } = await ctx.params;
  const input = await parseBody(req, campaignInput.partial());
  const stored = id === "new" ? null : await loadCampaign(id);
  const c = {
    subject: input.subject ?? stored?.subject ?? "",
    preheader: input.preheader ?? stored?.preheader ?? "",
    body: input.body ?? stored?.body ?? "",
    category: input.category ?? stored?.category ?? "news",
    channels: input.channels ?? stored?.channels ?? ["email"],
  };
  assertSendable(c);
  await rateLimit(`admin-campaign-test:${user.id}`, 10, 10 * 60);

  const origin = await emailOrigin();
  // In the app: a "[Test]" copy in your own bell (not counted in the campaign's numbers).
  if (c.channels.includes("app")) await notify(campaignNotification({ id: stored?.id ?? "new", ...c }, user, origin, undefined, { test: true }));
  if (!c.channels.includes("email")) return json({ ok: true, status: "app", to: user.email });

  const email = renderCampaign(c, user, origin);
  const { status, error } = await sendEmail({
    to: user.email,
    userId: user.id,
    template: "campaign",
    email: { ...email, subject: `[Test] ${email.subject}` },
    category: "transactional",
  });
  if (status === "failed") throw new ApiError(502, `The provider refused it: ${error ?? "unknown error"}`);
  return json({ ok: true, status, to: user.email });
});
