import { z } from "zod";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { body, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { verifyRegistration } from "@/lib/auth/webauthn";

export const POST = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const { response, name } = await body(req, z.object({ response: z.record(z.string(), z.unknown()), name: z.string().max(60).optional() }));
  const id = await verifyRegistration(user, response as unknown as RegistrationResponseJSON, name);
  return json({ ok: true, id });
});
