import { test, expect } from "@playwright/test";

/** ISO time of the coming Monday at hh:00 UTC. */
function nextMondayAt(h: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7));
  d.setUTCHours(h, 0, 0, 0);
  return d.toISOString();
}
import { emailSignIn, me, outbox, tick, uniqueEmail } from "./helpers";

test("progress follows the learner across devices; emails and unsubscribe work", async ({ browser }) => {
  const email = uniqueEmail("sync");
  const a = await browser.newPage();
  await a.goto("/learn");
  await a.evaluate(() =>
    localStorage.setItem(
      "learnrobotics:progress:v1",
      JSON.stringify({
        v: 1,
        level: "builder",
        completed: { "sense-think-act/what-is-a-robot": Date.now() - 86_400_000, "sense-think-act/open-and-closed-loop": Date.now() - 3_600_000 },
        last: { id: "sense-think-act/time-steps", step: 3, at: Date.now() },
      }),
    ),
  );
  await emailSignIn(a, email);
  await expect.poll(async () => Object.keys((await a.evaluate(() => fetch("/api/progress").then((r) => r.json()))).completed).length).toBe(2);

  // Finishing a project sends the chapter email.
  await a.evaluate(() =>
    fetch("/api/progress", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ completed: { "sense-think-act/project": Date.now() } }) }),
  );
  await expect.poll(() => outbox().some((m) => m.to === email && m.template === "chapterComplete")).toBe(true);

  // A second device pulls everything down.
  const b = await browser.newPage();
  await emailSignIn(b, email);
  await expect.poll(async () => Object.keys(JSON.parse((await b.evaluate(() => localStorage.getItem("learnrobotics:progress:v1"))) ?? "{}").completed ?? {}).length).toBe(3);

  // Account page: both sessions listed; sign out the other one.
  await a.goto("/account");
  await expect(a.getByText("This device")).toBeVisible();
  await a.getByRole("button", { name: "Sign out everywhere else" }).click();
  await expect(a.getByText("Signed out everywhere else.")).toBeVisible();
  expect((await me(b)).user).toBeNull();

  // Weekly digest (Monday morning, learner without a plan) + unsubscribe.
  const t = await tick(a, nextMondayAt(10));
  expect(t.scheduled.digests).toBeGreaterThan(0);
  const digest = outbox().filter((m) => m.to === email && m.template === "weeklyDigest").pop()!;
  const link = digest.text.match(/https?:\/\/\S+email\/unsubscribe\S+/)![0];
  await a.goto(link);
  await a.getByRole("button", { name: "Turn them off" }).click();
  await expect(a.getByText("Done")).toBeVisible();
  expect((await me(a)).user?.emailPrefs.progress).toBe(false);

  const forged = await a.request.post(link.replace(/s=[^&]+/, "s=forged").replace("/email/unsubscribe", "/api/email/unsubscribe"));
  expect(forged.status()).toBe(400);
});

test("data export and account deletion", async ({ page }) => {
  const email = uniqueEmail("delete");
  await emailSignIn(page, email);
  const exp = await page.request.get("/api/account/export");
  expect(exp.status()).toBe(200);
  expect((await exp.json()).account.email).toBe(email);

  await page.goto("/account");
  await page.getByLabel(/to confirm/).fill(email);
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  expect((await me(page)).user).toBeNull();
});
