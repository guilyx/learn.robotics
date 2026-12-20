import "server-only";
import { headers } from "next/headers";
import { env } from "@/lib/server/env";
import { ApiError } from "@/lib/server/api";

/** The site's origin for this request (https://host). Prefers NEXT_PUBLIC_SITE_URL when it matches. */
export async function requestOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const origin = `${proto}://${host}`;
  if (env.siteUrl && new URL(env.siteUrl).host === host) return env.siteUrl;
  return origin;
}

/** WebAuthn relying-party id: the bare hostname, no port. */
export async function rpInfo() {
  const origin = await requestOrigin();
  return { origin, rpID: new URL(origin).hostname, rpName: "learn.robotics" };
}

/**
 * Reject cross-site POSTs. Cookies are SameSite=Lax already; this adds a second check
 * using the browser's Origin / Sec-Fetch-Site headers.
 */
export async function assertSameOrigin() {
  const h = await headers();
  const site = h.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new ApiError(403, "Cross-site request refused.");
  const origin = h.get("origin");
  if (origin && origin !== (await requestOrigin())) throw new ApiError(403, "Cross-site request refused.");
}

export async function userAgent() {
  const ua = (await headers()).get("user-agent") ?? "";
  return describeAgent(ua);
}

/** "Chrome on macOS" style summary, for session lists and QR approval screens. */
export function describeAgent(ua: string) {
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "A browser";
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "an unknown device";
  return `${browser} on ${os}`;
}

export async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
}
