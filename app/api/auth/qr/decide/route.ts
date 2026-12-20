import { z } from "zod";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { body, json, route, ApiError } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { decideQr } from "@/lib/auth/qr";
import { passkeyCount } from "@/lib/auth/users";
import { verifyAuthentication } from "@/lib/auth/webauthn";

/**
 * The phone approves or denies a desktop sign-in. Approving needs a fresh passkey check
 * when the account has one, so a phone left unlocked and signed in isn't enough.
 */
export const POST = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const { id, decision, assertion } = await body(
    req,
    z.object({ id: z.string().min(8).max(64), decision: z.enum(["approve", "deny"]), assertion: z.record(z.string(), z.unknown()).optional() }),
  );
  if (decision === "approve" && (await passkeyCount(user.id)) > 0) {
    if (!assertion) throw new ApiError(400, "Confirm with your passkey to approve.");
    const { userId } = await verifyAuthentication(assertion as unknown as AuthenticationResponseJSON);
    if (userId !== user.id) throw new ApiError(403, "That passkey belongs to a different account.");
  }
  await decideQr(id, user.id, decision);
  return json({ ok: true });
});
