import { test, expect } from "@playwright/test";
import { addAuthenticator, emailSignIn, latestCode, me, outbox, uniqueEmail } from "./helpers";

test("email sign-up, create a passkey, sign back in with it", async ({ page }) => {
  await addAuthenticator(page);
  const email = uniqueEmail("passkey");
  await emailSignIn(page, email, { declinePasskey: false });
  await expect(page).toHaveURL(/\/signin\/passkey/);
  expect(outbox().some((m) => m.to === email && m.template === "welcome")).toBe(true);

  await page.getByRole("button", { name: "Create a passkey" }).click();
  await page.waitForURL("**/learn");
  expect((await me(page)).user?.passkeys).toBe(1);

  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  expect((await me(page)).user).toBeNull();

  // The virtual authenticator answers passkey autofill on the sign-in page, so we land in /learn.
  await page.goto("/signin");
  await page.waitForURL("**/learn");
  expect((await me(page)).user?.email).toBe(email);
});

test("wrong codes are counted and limited", async ({ page }) => {
  const email = uniqueEmail("wrong");
  await page.goto("/signin");
  await page.fill("#email", email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.waitForSelector('input[autocomplete="one-time-code"]');
  const right = latestCode(email);
  const wrong = right === "000000" ? "111111" : "000000";
  const res = await page.evaluate(
    ([e, c]) => fetch("/api/auth/email/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: e, code: c }) }).then(async (r) => [r.status, (await r.json()).error]),
    [email, wrong],
  );
  expect(res[0]).toBe(400);
  expect(String(res[1])).toContain("4 tries left");
});

test("scan to sign in: phone approves, desktop is signed in", async ({ browser }) => {
  const phone = await browser.newPage();
  await addAuthenticator(phone);
  const email = uniqueEmail("qr");
  await emailSignIn(phone, email, { declinePasskey: false });
  await phone.getByRole("button", { name: "Create a passkey" }).click();
  await phone.waitForURL("**/learn");

  const desktop = await browser.newPage();
  await desktop.goto("/signin");
  const started = desktop.waitForResponse((r) => r.url().includes("/api/auth/qr/start"));
  await desktop.getByText("Signed in on your phone?").click();
  const qr = (await (await started).json()) as { id: string; url: string; pairCode: string };
  await expect(desktop.getByRole("img", { name: "QR code to sign in" })).toBeVisible();

  await phone.goto(qr.url);
  await expect(phone.getByText(qr.pairCode)).toBeVisible();
  await phone.getByRole("button", { name: "Approve with passkey" }).click();
  await expect(phone.getByText("Approved")).toBeVisible();

  await desktop.waitForURL("**/learn");
  expect((await me(desktop)).user?.email).toBe(email);
  expect(outbox().some((m) => m.to === email && m.template === "newSignIn")).toBe(true);
  // ...and a security notice in the bell, on every device.
  const notices = (await phone.evaluate(() => fetch("/api/notifications").then((r) => r.json()))) as { items: { kind: string; title: string }[] };
  expect(notices.items.some((n) => n.kind === "sign_in" && n.title === "New sign-in with your phone")).toBe(true);

  // Single use: deciding again is refused.
  const again = await phone.evaluate(
    (id) => fetch("/api/auth/qr/decide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, decision: "deny" }) }).then((r) => r.status),
    qr.id,
  );
  expect(again).toBe(410);
});

test("cross-site POSTs are refused", async ({ page }) => {
  await page.goto("/");
  const status = await page.evaluate(() =>
    fetch("/api/auth/email/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "x@example.com" }) }).then((r) => r.status),
  );
  expect(status).toBe(200); // same-origin is fine
  const res = await page.request.post("/api/auth/email/start", { headers: { Origin: "https://evil.example" }, data: { email: "x@example.com" } });
  expect(res.status()).toBe(403);
});

test("admin area is hidden from learners and open to admins", async ({ page }) => {
  await emailSignIn(page, uniqueEmail("learner"));
  expect((await page.goto("/admin"))?.status()).toBe(404);
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await emailSignIn(page, "admin@example.com");
  expect((await me(page)).user?.role).toBe("admin");
  expect((await page.goto("/admin"))?.status()).toBe(200);
});

test("one-tap email link: opening it changes nothing, Continue signs in", async ({ page, request }) => {
  const email = uniqueEmail("link");
  await page.goto("/signin");
  await page.fill("#email", email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.waitForSelector('input[autocomplete="one-time-code"]');
  const mail = outbox().filter((m) => m.to === email && m.template === "signInCode").pop()!;
  const link = mail.text.match(/https?:\/\/\S+\/auth\/link\?t=\S+/)![0];

  // A mail scanner fetching the link must not use it up.
  expect((await request.get(link)).status()).toBe(200);

  await page.goto(link);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/(learn|signin\/passkey)/);
  expect((await me(page)).user?.email).toBe(email);
});
