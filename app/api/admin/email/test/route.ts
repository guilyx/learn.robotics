import { z } from "zod";
import { ApiError, body, json, route } from "@/lib/server/api";
import { assertSameOrigin, requestOrigin } from "@/lib/auth/request";
import { requireAdmin } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { sendEmail } from "@/lib/email/send";
import { sampleEmail, TEMPLATE_NAMES } from "@/lib/admin/email-samples";

/** Send one template, filled with sample data, to the signed-in admin's own address. */
export const POST = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireAdmin();
  const { template, variant } = await body(req, z.object({ template: z.enum(TEMPLATE_NAMES), variant: z.string().max(20).optional() }));
  await rateLimit(`admin-test-email:${user.id}`, 10, 10 * 60);

  const email = sampleEmail(template, await requestOrigin(), user.id, variant);
  if (!email) throw new ApiError(400, "That template has no sample data yet.");

  const { status, error } = await sendEmail({
    to: user.email,
    userId: user.id,
    template,
    email: { ...email, subject: `[Test] ${email.subject}` },
  });
  if (status === "failed") throw new ApiError(502, `The provider refused it: ${error ?? "unknown error"}`);
  return json({ ok: true, status, to: user.email });
});
