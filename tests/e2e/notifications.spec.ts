import { test, expect, type Page } from "@playwright/test";
import { emailSignIn, mailsTo, tick, uniqueEmail } from "./helpers";

type Item = { id: string; kind: string; title: string; body: string; href: string | null; readAt: string | null };
const list = (page: Page) => page.evaluate(() => fetch("/api/notifications?limit=50").then((r) => r.json())) as Promise<{ items: Item[]; unread: number }>;
const send = (page: Page, method: string, path: string, data?: unknown) =>
  page.evaluate(
    ([m, p, d]) =>
      fetch(p as string, { method: m as string, headers: { "Content-Type": "application/json" }, body: d === undefined ? undefined : JSON.stringify(d) }).then(async (r) => ({
        status: r.status,
        json: await r.json().catch(() => ({})),
      })),
    [method, path, data] as const,
  );
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const bellOf = (page: Page) => page.getByRole("button", { name: /^Notifications/ });

test("bell: welcome and chapter notices, open one, mark all read", async ({ page }) => {
  await emailSignIn(page, uniqueEmail("bell"));
  const bell = bellOf(page);
  // A new account starts with a welcome.
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");

  // Finishing chapter 1's project adds a notice (once, however often progress syncs).
  for (let i = 0; i < 2; i++) await send(page, "PUT", "/api/progress", { completed: { "sense-think-act/project": Date.now() } });
  expect((await list(page)).items.filter((n) => n.kind === "chapter")).toHaveLength(1);
  await page.reload();
  await expect(bell).toHaveAccessibleName("Notifications, 2 unread");

  await bell.click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await expect(panel.getByText("Welcome to learn.robotics")).toBeVisible();
  await panel.getByRole("button", { name: /Chapter 1 done/ }).click();
  await page.waitForURL("**/learn/frames");
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");

  // The full list: mark everything read, the unread tab empties.
  await page.goto("/notifications");
  await expect(page.getByText("Welcome to learn.robotics")).toBeVisible();
  await page.getByRole("button", { name: "Mark all read" }).click();
  await expect(bell).toHaveAccessibleName("Notifications");
  await page.getByRole("tab", { name: /Unread/ }).click();
  await expect(page.getByText("All caught up")).toBeVisible();
  expect((await list(page)).unread).toBe(0);
});

test("in-app reminders: own switch, pop up while you're here, gone with the day", async ({ page }) => {
  const email = uniqueEmail("remind");
  await emailSignIn(page, email);
  // Reminders in the app only (email off), every day at 09:00 UTC.
  const saved = await send(page, "PUT", "/api/plan", {
    days: [0, 1, 2, 3, 4, 5, 6],
    minutes: 15,
    reminderTime: "09:00",
    timezone: "UTC",
    reminders: false,
    weekly: false,
    appReminders: true,
    appWeekly: false,
  });
  expect(saved.status).toBe(200);

  // The reminder arrives while the learner is on the site: the bell picks it up and a toast shows.
  await page.goto("/learn");
  const bell = bellOf(page);
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");
  await tick(page, `${day(1)}T09:30:00Z`);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const toast = page.getByRole("status").filter({ hasText: "Time for today's 15 minutes" });
  await expect(toast).toBeVisible();
  await expect(bell).toHaveAccessibleName("Notifications, 2 unread");
  expect(mailsTo(email, "studyReminder")).toHaveLength(0);

  const reminders = (await list(page)).items.filter((n) => n.kind === "reminder");
  expect(reminders).toHaveLength(1);
  expect(reminders[0].href).toMatch(/^\/learn\//);
  expect(reminders[0].body).toMatch(/^Next up: /);

  // A reminder for a day that's already over never shows. (Checked before opening a lesson:
  // studying that day would skip it for a different reason.)
  await tick(page, `${day(-3)}T09:30:00Z`);
  const exported = (await page.evaluate(() => fetch("/api/account/export").then((r) => r.json()))) as { notifications: { kind: string }[] };
  expect(exported.notifications.filter((n) => n.kind === "reminder")).toHaveLength(2); // made…
  expect((await list(page)).items.filter((n) => n.kind === "reminder")).toHaveLength(1); // …but hidden

  // Clicking the toast opens the lesson (focus mode: no bell, no pop-ups) and marks it read.
  await toast.getByRole("button", { name: /Time for today's/ }).click();
  await page.waitForURL(reminders[0].href!);
  await expect(bell).toHaveCount(0);
  await expect.poll(async () => (await list(page)).unread).toBe(1);

  // Switch in-app reminders off from the settings grid: no more.
  await page.goto("/account#notifications");
  const sw = page.getByRole("switch", { name: "Study reminders in the app" });
  await expect(sw).toHaveAttribute("aria-checked", "true");
  const patched = page.waitForResponse((r) => r.url().endsWith("/api/account") && r.request().method() === "PATCH");
  await sw.click();
  expect((await patched).status()).toBe(200);
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await tick(page, `${day(2)}T09:30:00Z`);
  expect((await list(page)).items.filter((n) => n.kind === "reminder")).toHaveLength(1);
});

test("campaign in the app only: right bells, no email, full message on the site", async ({ browser }) => {
  const fan = uniqueEmail("fan");
  const other = uniqueEmail("other");
  const a = await browser.newPage();
  await emailSignIn(a, fan);
  await send(a, "PATCH", "/api/account", { name: "Grace Hopper", level: "explorer" });
  const b = await browser.newPage();
  await emailSignIn(b, other);
  await send(b, "PATCH", "/api/account", { level: "builder" });

  const admin = await browser.newPage();
  await emailSignIn(admin, "admin@example.com");
  const created = await send(admin, "POST", "/api/admin/campaigns", {
    name: "New visual (app only)",
    subject: "{{first_name}}: a new visual",
    preheader: "Drag the ball, watch it roll.",
    body: "Hi {{first_name}},\n\nThere's a **new** visual in [the journey](/learn).\n\n- Drag the ball\n- Watch it roll\n\n[[Try it|/learn]]",
    category: "news",
    channels: ["app"],
    audience: { levels: ["explorer"], joinedWithinDays: 1 },
  });
  expect(created.status, JSON.stringify(created.json)).toBe(201);
  const id = created.json.id as string;

  const preview = await send(admin, "POST", `/api/admin/campaigns/${id}/preview`, {});
  expect(preview.json.recipients).toBe(0);
  expect(preview.json.appRecipients).toBeGreaterThan(0);

  const sent = await send(admin, "POST", `/api/admin/campaigns/${id}/send`, {});
  expect(sent.status, JSON.stringify(sent.json)).toBe(200);
  expect(mailsTo(fan, "campaign")).toHaveLength(0);

  const notice = (await list(a)).items.find((n) => n.kind === "campaign");
  expect(notice?.title).toBe("Grace: a new visual");
  expect(notice?.body).toBe("Drag the ball, watch it roll.");
  expect((await list(b)).items.some((n) => n.kind === "campaign")).toBe(false);

  // The full message, personalised, rendered on the site; opening it marks it read.
  await a.goto(notice!.href!);
  await expect(a.getByRole("heading", { name: "Grace: a new visual" })).toBeVisible();
  await expect(a.getByText("Hi Grace,")).toBeVisible();
  await expect(a.getByRole("link", { name: "the journey" })).toHaveAttribute("href", "/learn");
  await expect(a.getByRole("listitem").filter({ hasText: "Watch it roll" })).toBeVisible();
  await expect(a.getByRole("link", { name: /Try it/ })).toBeVisible();
  await expect.poll(async () => (await list(a)).items.find((n) => n.id === notice!.id)?.readAt).not.toBeNull();

  // The admin sees it: shown in one bell, opened once.
  await admin.goto(`/admin/email/campaigns/${id}`);
  await expect(admin.getByText("100% of notices")).toBeVisible();

  // A test send puts a "[Test]" copy in the admin's own bell.
  const t = await send(admin, "POST", `/api/admin/campaigns/${id}/test`, {});
  expect(t.status, JSON.stringify(t.json)).toBe(200);
  expect((await list(admin)).items.some((n) => n.title === "[Test] there: a new visual")).toBe(true);

  // Someone else's notice isn't yours to read.
  expect(await b.evaluate((href) => fetch(href).then((r) => r.status), notice!.href!)).toBe(404);
});
