import { after } from "next/server";
import { json, route } from "@/lib/server/api";
import { env } from "@/lib/server/env";
import { emailOrigin } from "@/lib/email/origin";
import { tick } from "@/lib/email/scheduler";
import { getSession, publicUser } from "@/lib/auth/session";
import { passkeyCount } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  // Every page load asks who's signed in, so this is a good heartbeat for the email scheduler:
  // after the response is sent, run it (a lease limits it to once a minute across all servers).
  if (env.tickOnTraffic) {
    const origin = await emailOrigin();
    after(() => tick({ origin }).catch((e) => console.error("email tick failed", e)));
  }
  const s = await getSession();
  if (!s) return json({ user: null }, { headers: { "Cache-Control": "no-store" } });
  return json({ user: publicUser(s.user, await passkeyCount(s.user.id)) }, { headers: { "Cache-Control": "no-store" } });
});
