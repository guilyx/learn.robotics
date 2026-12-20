import { z } from "zod";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { body, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { verifyAuthentication } from "@/lib/auth/webauthn";
import { createSession, publicUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { eq } from "drizzle-orm";
import { passkeyCount } from "@/lib/auth/users";
import { ApiError } from "@/lib/server/api";

export const POST = route(async (req: Request) => {
  await assertSameOrigin();
  const { response } = await body(req, z.object({ response: z.record(z.string(), z.unknown()) }));
  const { userId } = await verifyAuthentication(response as unknown as AuthenticationResponseJSON);
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!user) throw new ApiError(400, "That account no longer exists.");
  await createSession(user.id, "passkey");
  return json({ user: publicUser(user, await passkeyCount(user.id)) });
});
