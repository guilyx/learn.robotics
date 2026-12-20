import { json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { registrationOptions } from "@/lib/auth/webauthn";

export const POST = route(async () => {
  await assertSameOrigin();
  const { user } = await requireUser();
  return json(await registrationOptions(user));
});
