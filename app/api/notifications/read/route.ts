import { z } from "zod";
import { body, json, route } from "@/lib/server/api";
import { assertSameOrigin } from "@/lib/auth/request";
import { requireUser } from "@/lib/auth/session";
import { markRead, unreadCount } from "@/lib/notifications";

/** Mark some notifications read ({ ids }) or all of them ({ all: true }). */
export const POST = route(async (req: Request) => {
  await assertSameOrigin();
  const { user } = await requireUser();
  const input = await body(req, z.union([z.object({ ids: z.array(z.string().max(64)).max(200) }), z.object({ all: z.literal(true) })]));
  const changed = await markRead(user.id, "all" in input ? "all" : input.ids);
  return json({ ok: true, changed, unread: await unreadCount(user.id) });
});
