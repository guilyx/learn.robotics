import { z } from "zod";
import { json, route, ApiError } from "@/lib/server/api";
import { requireUser } from "@/lib/auth/session";
import { listNotifications, unreadCount } from "@/lib/notifications";

export const dynamic = "force-dynamic";

const query = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.iso.datetime().optional(),
  unread: z.enum(["1", "0"]).optional(),
});

/** The bell: newest notifications first, plus how many are unread. Page with ?before=<nextBefore>. */
export const GET = route(async (req: Request) => {
  const { user } = await requireUser();
  const q = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) throw new ApiError(400, "Invalid request.");
  const { limit, before, unread } = q.data;
  const [page, count] = await Promise.all([
    listNotifications(user.id, { limit, before: before ? new Date(before) : undefined, unread: unread === "1" }),
    unreadCount(user.id),
  ]);
  return json({ ...page, unread: count }, { headers: { "Cache-Control": "no-store" } });
});
