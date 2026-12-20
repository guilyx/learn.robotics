import { json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { destroySession } from "@/lib/auth/session";

export const POST = route(async () => {
  await assertSameOrigin();
  await destroySession();
  return json({ ok: true });
});
