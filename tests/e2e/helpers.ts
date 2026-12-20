import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";

const outboxDir = () => path.resolve(process.env.E2E_OUTBOX ?? ".data/outbox");

export type Mail = { id: string; providerId: string; to: string; template: string; category: string; subject: string; text: string };

export function outbox(): Mail[] {
  const dir = outboxDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Mail);
}

export function latestCode(to: string) {
  const mail = outbox().filter((m) => m.to === to && m.template === "signInCode").pop();
  if (!mail) throw new Error(`no sign-in email for ${to}`);
  return mail.text.match(/code is (\d{3}) (\d{3})/)!.slice(1).join("");
}

export const uniqueEmail = (tag: string) => `${tag}+${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`;

/** A Chrome virtual authenticator, so passkey ceremonies complete without a human. */
export async function addAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
}

export const me = (page: Page) =>
  page.evaluate(() => fetch("/api/auth/me").then((r) => r.json())) as Promise<{
    user: null | { email: string; passkeys: number; role: string; emailPrefs: Record<string, boolean> };
  }>;

/** Sign in (or up) with an email code; declines the passkey prompt if it appears. */
export async function emailSignIn(page: Page, email: string, { declinePasskey = true } = {}) {
  await page.goto("/signin");
  await page.fill("#email", email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.waitForSelector('input[autocomplete="one-time-code"]');
  await page.fill('input[autocomplete="one-time-code"]', latestCode(email));
  await page.waitForURL((u) => /\/(learn|signin\/passkey)/.test(u.pathname));
  if (declinePasskey && page.url().includes("/signin/passkey")) {
    await page.getByRole("button", { name: "Not now" }).click();
    await page.waitForURL("**/learn");
  }
}

/** Run the email scheduler at a simulated moment. */
export const tick = (page: Page, now: string) =>
  page.evaluate((n) => fetch(`/api/cron/tick?now=${encodeURIComponent(n)}`).then((r) => r.json()), now) as Promise<{
    ran: boolean;
    scheduled: Record<string, number>;
    sent: number;
    skipped: number;
  }>;

export const mailsTo = (to: string, template?: string) => outbox().filter((m) => m.to === to && (!template || m.template === template));
