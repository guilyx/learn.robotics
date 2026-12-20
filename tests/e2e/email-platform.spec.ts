import { createHmac } from "node:crypto";
import { test, expect } from "@playwright/test";
import { emailSignIn, mailsTo, tick, uniqueEmail } from "./helpers";

/** Next Monday 2026-style: the coming Monday's date (UTC), as "YYYY-MM-DD". */
function nextMonday() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7));
  return d.toISOString().slice(0, 10);
}

function svixHeaders(body: string) {
  const secret = process.env.E2E_WEBHOOK_SECRET!;
  const id = `msg_${Date.now()}`;
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${body}`).digest("base64");
  return { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${sig}`, "content-type": "application/json" };
}

test("study plan: reminders at the learner's local time, weekly plan on Monday, no duplicates", async ({ page }) => {
  const email = uniqueEmail("plan");
  await emailSignIn(page, email);
  const monday = nextMonday();

  // Paris is UTC+1 in winter: 18:00 local = 17:00 UTC.
  const saved = await page.evaluate(() =>
    fetch("/api/plan", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days: [1, 3, 5], minutes: 20, reminderTime: "18:00", timezone: "Europe/Paris", reminders: true, weekly: true }),
    }).then((r) => r.status),
  );
  expect(saved).toBe(200);

  // 17:30 local: before the reminder time. Monday plan goes out (after 08:00 local), no reminder yet.
  let t = await tick(page, `${monday}T16:30:00Z`);
  expect(mailsTo(email, "studyReminder")).toHaveLength(0);
  expect(mailsTo(email, "studyPlan")).toHaveLength(1);
  expect(mailsTo(email, "studyPlan")[0].subject).toMatch(/^Your week:/);

  // 18:30 local: reminder.
  t = await tick(page, `${monday}T17:30:00Z`);
  expect(t.sent).toBeGreaterThan(0);
  const reminder = mailsTo(email, "studyReminder");
  expect(reminder).toHaveLength(1);
  expect(reminder[0].subject).toMatch(/^Your 20 minutes: /);
  expect(reminder[0].text).toContain("/plan");

  // Running the scheduler again sends nothing twice.
  await tick(page, `${monday}T17:45:00Z`);
  await tick(page, `${monday}T18:30:00Z`);
  expect(mailsTo(email, "studyReminder")).toHaveLength(1);
  expect(mailsTo(email, "studyPlan")).toHaveLength(1);

  // Tuesday isn't a study day.
  const tuesday = new Date(Date.parse(`${monday}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  await tick(page, `${tuesday}T17:30:00Z`);
  expect(mailsTo(email, "studyReminder")).toHaveLength(1);

  // Turning reminders off is respected.
  await page.evaluate(() => fetch("/api/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emailPrefs: { reminders: false } }) }));
  const wednesday = new Date(Date.parse(`${monday}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
  await tick(page, `${wednesday}T17:30:00Z`);
  expect(mailsTo(email, "studyReminder")).toHaveLength(1);
});

test("plan page: build a plan, save it, email it", async ({ page }) => {
  const email = uniqueEmail("planui");
  await emailSignIn(page, email);
  await page.goto("/plan");
  await expect(page.getByText("You'll finish", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sa", exact: true }).click(); // add Saturday
  await page.getByRole("button", { name: "30 min" }).click();
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByText("Plan saved.")).toBeVisible();
  const plan = await page.evaluate(() => fetch("/api/plan").then((r) => r.json()));
  expect(plan.plan.minutes).toBe(30);
  expect(plan.plan.days).toContain(6);
  await page.getByRole("button", { name: "Email me this plan" }).click();
  await expect(page.getByText(`Sent to ${email}.`)).toBeVisible();
  const mail = mailsTo(email, "studyPlan").pop()!;
  expect(mail.subject).toBe("Your learn.robotics plan");
  expect(mail.text).toMatch(/finish on/);
});

test("Resend webhooks: signature checked, bounces suppress the address", async ({ page, request }) => {
  const email = uniqueEmail("bounce");
  await emailSignIn(page, email);
  await page.evaluate(() =>
    fetch("/api/plan", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days: [0, 1, 2, 3, 4, 5, 6], minutes: 10, reminderTime: "09:00", timezone: "UTC" }),
    }),
  );
  const welcome = mailsTo(email, "welcome")[0];

  const forged = JSON.stringify({ type: "email.bounced", data: { email_id: welcome.providerId } });
  const bad = await request.post("/api/webhooks/resend", { data: forged, headers: { ...svixHeaders(forged), "svix-signature": "v1,AAAA" } });
  expect(bad.status()).toBe(401);

  const delivered = JSON.stringify({ type: "email.delivered", created_at: new Date().toISOString(), data: { email_id: welcome.providerId } });
  expect((await request.post("/api/webhooks/resend", { data: delivered, headers: svixHeaders(delivered) })).status()).toBe(200);

  const bounce = JSON.stringify({ type: "email.bounced", created_at: new Date().toISOString(), data: { email_id: welcome.providerId, bounce: { type: "Permanent", message: "Mailbox does not exist" } } });
  expect((await request.post("/api/webhooks/resend", { data: bounce, headers: svixHeaders(bounce) })).status()).toBe(200);

  // Suppressed: the daily reminder no longer goes out, but sign-in codes still do.
  await tick(page, `${nextMonday()}T09:30:00Z`);
  expect(mailsTo(email, "studyReminder")).toHaveLength(0);
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  const before = mailsTo(email, "signInCode").length;
  await page.goto("/signin");
  await page.fill("#email", email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.waitForSelector('input[autocomplete="one-time-code"]');
  expect(mailsTo(email, "signInCode").length).toBe(before + 1);
});

test("campaigns: admin writes one, the right learners get it, personalised", async ({ browser }) => {
  // Two learners: one keeps news on, one turns it off.
  const keen = uniqueEmail("keen");
  const quiet = uniqueEmail("quiet");
  const k = await browser.newPage();
  await emailSignIn(k, keen);
  await k.evaluate(() => fetch("/api/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Ada Lovelace" }) }));
  const q = await browser.newPage();
  await emailSignIn(q, quiet);
  await q.evaluate(() => fetch("/api/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emailPrefs: { news: false } }) }));

  const admin = await browser.newPage();
  await emailSignIn(admin, "admin@example.com");
  const post = (path: string, data?: unknown) =>
    admin.evaluate(
      ([p, d]) => fetch(p as string, { method: "POST", headers: { "Content-Type": "application/json" }, body: d === undefined ? undefined : JSON.stringify(d) }).then(async (r) => ({ status: r.status, json: await r.json() })),
      [path, data],
    );

  const created = await post("/api/admin/campaigns", {
    name: "Chapter 11 is out",
    subject: "{{first_name}}, a new chapter",
    preheader: "Diffusion models, visually.",
    body: "Hi {{first_name}},\n\nYou're on **{{progress}}**. Next up for you: {{next_lesson}}.\n\n[[Open it|https://learn.example/learn]]",
    category: "news",
    audience: { joinedWithinDays: 1 },
  });
  expect(created.status).toBe(201);
  const id = created.json.id as string;

  const preview = await post(`/api/admin/campaigns/${id}/preview`, {});
  expect(preview.status, JSON.stringify(preview.json)).toBe(200);
  expect(preview.json.recipients).toBeGreaterThan(0);

  const sent = await post(`/api/admin/campaigns/${id}/send`, {});
  expect(sent.status, JSON.stringify(sent.json)).toBe(200);

  await expect.poll(() => mailsTo(keen, "campaign").length).toBe(1);
  const mail = mailsTo(keen, "campaign")[0];
  expect(mail.subject).toBe("Ada, a new chapter");
  expect(mail.text).toContain("Hi Ada,");
  expect(mail.text).toMatch(/You're on \d+ of 44/);
  expect(mail.text).toContain("Open it: https://learn.example/learn");
  expect(mailsTo(quiet, "campaign")).toHaveLength(0);

  // Learners can't reach the admin API.
  const blocked = await k.evaluate(() => fetch("/api/admin/campaigns", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then((r) => r.status));
  expect(blocked).toBe(404);
});

test("the scheduler sends what it queues in the same run (real clock)", async ({ page }) => {
  const email = uniqueEmail("samerun");
  await emailSignIn(page, email);
  // Make a reminder due right now, in UTC.
  const now = new Date();
  const hhmm = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
  await page.evaluate(
    (t) =>
      fetch("/api/plan", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: [0, 1, 2, 3, 4, 5, 6], minutes: 20, reminderTime: t, timezone: "UTC" }),
      }),
    hhmm,
  );
  const res = await page.evaluate(() => fetch("/api/cron/tick").then((r) => r.json()));
  expect(res.scheduled.reminders).toBe(1);
  expect(mailsTo(email, "studyReminder")).toHaveLength(1);
});
