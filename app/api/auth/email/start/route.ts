import { z } from "zod";
import { body, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { startEmailSignIn } from "@/lib/auth/email-code";

export const POST = route(async (req: Request) => {
  await assertSameOrigin();
  const { email } = await body(req, z.object({ email: z.string() }));
  await startEmailSignIn(email);
  return json({ ok: true });
});
