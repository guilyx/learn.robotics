import { z } from "zod";
import { body, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { verifyEmailCode } from "@/lib/auth/email-code";
import { passkeyCount } from "@/lib/auth/users";
import { publicUser } from "@/lib/auth/session";

export const POST = route(async (req: Request) => {
  await assertSameOrigin();
  const { email, code } = await body(req, z.object({ email: z.string(), code: z.string() }));
  const { user, isNew } = await verifyEmailCode(email, code);
  return json({ user: publicUser(user, await passkeyCount(user.id)), isNew });
});
