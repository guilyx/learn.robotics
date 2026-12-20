import { json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { rateLimit } from "@/lib/auth/rate-limit";
import { clientIp } from "@/lib/auth/request";
import { authenticationOptions } from "@/lib/auth/webauthn";

export const POST = route(async () => {
  await assertSameOrigin();
  await rateLimit(`passkey-options:${await clientIp()}`, 60, 60 * 10);
  return json(await authenticationOptions());
});
