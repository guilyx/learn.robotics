import "server-only";
import { headers } from "next/headers";
import { env } from "./env";
import { ApiError } from "./api";

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Outside production a missing secret is allowed. */
export async function assertCron() {
  const auth = (await headers()).get("authorization") ?? "";
  if (env.cronSecret) {
    if (auth !== `Bearer ${env.cronSecret}`) throw new ApiError(401, "Unauthorized.");
  } else if (env.isProd) {
    throw new ApiError(503, "CRON_SECRET is not set.");
  }
}
