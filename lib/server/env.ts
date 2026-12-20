import "server-only";

/**
 * Server configuration, read from environment variables. See .env.example.
 * Missing values fall back to safe development defaults, except where production needs them.
 */
const isProd = process.env.NODE_ENV === "production" && !process.env.LEARNROBOTICS_TEST;

function authSecret() {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (isProd && process.env.VERCEL) throw new Error("AUTH_SECRET must be set (32+ random characters).");
  return "dev-only-secret-do-not-use-in-production-0123456789";
}

export const env = {
  isProd,
  /** Public URL of the site, e.g. https://learn.robotics. Used in emails and as the WebAuthn origin when set. */
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, ""),
  get authSecret() {
    return authSecret();
  },
  adminEmails: (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  emailFrom: process.env.EMAIL_FROM ?? "learn.robotics <hello@learn.robotics>",
  resendApiKey: process.env.RESEND_API_KEY ?? "",
  /** "resend" when a key is set; otherwise "log" (console + database), or "file" for tests. */
  emailTransport: (process.env.EMAIL_TRANSPORT ?? (process.env.RESEND_API_KEY ? "resend" : "log")) as "resend" | "log" | "file",
  cronSecret: process.env.CRON_SECRET ?? "",
  /** Resend webhook signing secret (whsec_…), for delivery, bounce and complaint events. */
  resendWebhookSecret: process.env.RESEND_WEBHOOK_SECRET ?? "",
  /** Let normal site traffic run the email scheduler (at most once a minute). On by default. */
  tickOnTraffic: process.env.EMAIL_TICK_ON_TRAFFIC !== "0",
};
