import { json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { emailOrigin } from "@/lib/email/origin";
import { campaignReach } from "@/lib/email/audience";
import { campaignInput, loadCampaign, parseBody, renderCampaign, toAudience } from "@/lib/admin/email";
import { audienceSummary, EDITABLE } from "@/lib/admin/email-meta";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Render a campaign for the signed-in admin and count who'd get it.
 * Fields in the body override the stored campaign, so the composer can preview unsaved edits.
 * Use the id "new" to preview a campaign that hasn't been saved yet.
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
    audience: input.audience ? toAudience(input.audience) : (stored?.audience ?? {}),
    channels: input.channels ?? stored?.channels ?? ["email"],
  };
  const email = renderCampaign(c, user, await emailOrigin());
  const live = !stored || EDITABLE.includes(stored.status);
  const reach = live ? await campaignReach(c) : { email: stored.recipients, app: stored.appRecipients };
  return json({
    subject: email.subject,
    preheader: c.preheader,
    html: email.html,
    text: email.text,
    /** by email */
    recipients: reach.email,
    /** in the app (the bell) */
    appRecipients: reach.app,
    channels: c.channels,
    audience: audienceSummary(c.audience),
  });
});
