import "server-only";
import { env } from "@/lib/server/env";
import { requestOrigin } from "@/lib/auth/request";

/** Base URL for links inside emails: the configured site URL, else this request's origin. */
export async function emailOrigin() {
  return env.siteUrl || (await requestOrigin());
}
