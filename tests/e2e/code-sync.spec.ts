import { test, expect, type Page } from "@playwright/test";
import { emailSignIn, uniqueEmail } from "./helpers";

type Item = { key: string; code: string | null; at: number };
const items = (page: Page) => page.evaluate(() => fetch("/api/code").then((r) => r.json())) as Promise<{ items: Item[] }>;
const item = async (page: Page, match: (k: string) => boolean) => (await items(page)).items.find((i) => match(i.key));
const put = (page: Page, data: unknown) =>
  page.evaluate((d) => fetch("/api/code", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).then((r) => r.status), data);

const editor = (page: Page, i = 0) => page.locator(".cm-content").nth(i);
/** Replace a cell's code the way a person would: click in, select all, type. */
async function replaceCode(page: Page, i: number, text: string) {
  await editor(page, i).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(text);
}

const LESSON = "/learn/sense-think-act/time-steps?s=1";
const isLessonCell = (k: string) => k.startsWith("sense-think-act/time-steps:");

test("playground and lesson code follow you to another device; a reset does too, live", async ({ browser }) => {
  const email = uniqueEmail("code");
  const a = await browser.newPage();
  await emailSignIn(a, email);

  await a.goto("/playground");
  await expect(a.getByText("Saved to your account")).toBeVisible();
  await replaceCode(a, 0, "total = 6 * 7");
  await expect.poll(async () => (await item(a, (k) => k === "playground:notebook"))?.code ?? "").toContain("total = 6 * 7");

  await a.goto(LESSON);
  await expect(editor(a)).toContainText("acceleration");
  await replaceCode(a, 0, "d = 99");
  await expect.poll(async () => (await item(a, isLessonCell))?.code).toBe("d = 99");

  // Another device: everything is there.
  const b = await browser.newPage();
  await emailSignIn(b, email);
  await b.goto("/playground");
  await expect(editor(b)).toContainText("total = 6 * 7");
  await b.goto(LESSON);
  await expect(editor(b)).toContainText("d = 99");

  // B resets the cell. A still has the lesson open: coming back to the tab brings the reset in.
  await b.getByTitle("Reset code").click();
  await expect(editor(b)).toContainText("acceleration");
  await expect.poll(async () => (await item(b, isLessonCell))?.code).toBeNull();
  await a.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(editor(a)).toContainText("acceleration");
});

test("someone else signing in on the same device doesn't get your code", async ({ page }) => {
  const owner = uniqueEmail("owner");
  const guest = uniqueEmail("guest");
  await emailSignIn(page, owner);
  await page.goto("/playground");
  await replaceCode(page, 0, "mine = 1");
  await expect.poll(async () => (await item(page, (k) => k === "playground:notebook"))?.code ?? "").toContain("mine = 1");

  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await emailSignIn(page, guest);
  await page.goto("/playground");
  await expect(page.getByText("Saved to your account")).toBeVisible();
  await expect(editor(page)).toContainText("This is real Python");
  expect((await items(page)).items).toHaveLength(0);

  // The owner signs back in: their code comes back from the account.
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await emailSignIn(page, owner);
  await page.goto("/playground");
  await expect(editor(page)).toContainText("mine = 1");
});

test("code API: the newest edit wins, resets are kept, bad input is refused", async ({ page, request }) => {
  await emailSignIn(page, uniqueEmail("codeapi"));
  const now = Date.now();
  expect(await put(page, { items: [{ key: "demo/lesson:abc", code: "new", at: now }] })).toBe(200);
  // An older edit arriving late changes nothing.
  expect(await put(page, { items: [{ key: "demo/lesson:abc", code: "old", at: now - 60_000 }] })).toBe(200);
  expect((await item(page, (k) => k === "demo/lesson:abc"))?.code).toBe("new");
  // A reset is an edit too.
  expect(await put(page, { items: [{ key: "demo/lesson:abc", code: null, at: now + 1000 }] })).toBe(200);
  expect((await item(page, (k) => k === "demo/lesson:abc"))?.code).toBeNull();
  // Only what changed since a moment: nothing, right after.
  const since = await page.evaluate(() => fetch(`/api/code?since=${Date.now() + 1000}`).then((r) => r.json()));
  expect(since.items).toHaveLength(0);

  expect(await put(page, { items: [{ key: "bad key <b>", code: "x", at: now }] })).toBe(400);
  expect(await put(page, { items: [{ key: "big:1", code: "x".repeat(100_001), at: now }] })).toBe(400);
  // Signed out: nothing.
  expect((await request.get("/api/code")).status()).toBe(401);
});
