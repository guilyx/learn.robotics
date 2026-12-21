# Running and deploying learn.robotics

## Local development

```bash
npm install
npm run dev
```

That's it. With no configuration you get:

- an embedded Postgres (PGlite) in `./.data/pglite`, migrated automatically,
- emails printed to the terminal (and listed in the admin dashboard) instead of sent,
- sign-in by email code or passkey on `http://localhost:3000` (browsers allow passkeys on localhost).

To see the admin dashboard, put your email in `ADMIN_EMAILS` in `.env.local`, restart, and sign in.
`npx tsx --tsconfig tsconfig.json scripts/seed-demo.ts` fills the embedded database with demo learners (stop the dev server first: the embedded database allows one process at a time).

## Checks

```bash
npm run typecheck       # TypeScript
npm run check:content   # every lesson compiles, renders, and its Python solutions pass their tests
npm run palette         # colour contrast + colour-blindness checks for both themes
npm run test:e2e        # accounts end to end: email codes, passkeys, QR sign-in, sync, emails
npm run build
```

`test:e2e` starts its own server on port 3300 with a throwaway database and a file outbox, so it never touches your dev data. Passkeys are exercised with Chrome's virtual authenticator.

## Deploying to Vercel

The full step-by-step guide, with checks and troubleshooting, is in **[DEPLOYING.md](DEPLOYING.md)**. In short:

1. **Import the repo** in Vercel. The build command is picked up from `vercel-build`: it runs database migrations, then `next build`.
2. **Add a database.** Vercel → Storage → add **Neon** (Postgres) from the Marketplace and connect it to the project. That sets `DATABASE_URL`. Any Postgres works; use the pooled connection string.
3. **Set environment variables** (Production, and Preview if you want previews to work):

   | Variable | What |
   | --- | --- |
   | `NEXT_PUBLIC_SITE_URL` | `https://your-domain.com`. Passkeys are bound to this domain. |
   | `AUTH_SECRET` | `openssl rand -base64 48` |
   | `RESEND_API_KEY` | From resend.com, after verifying your sending domain |
   | `EMAIL_FROM` | e.g. `learn.robotics <hello@your-domain.com>` (must be on the verified domain) |
   | `ADMIN_EMAILS` | Your email(s), comma-separated |
   | `CRON_SECRET` | `openssl rand -hex 32`. Vercel Cron sends it to `/api/cron/*`. |
   | `RESEND_WEBHOOK_SECRET` | The signing secret of the Resend webhook (step 5) |

4. **Deploy.** `vercel.json` runs the email scheduler once a day as a backstop (see "Email" below for timing).
5. **Resend webhook (recommended).** In Resend → Webhooks, add `https://your-domain.com/api/webhooks/resend` with the events `email.delivered`, `email.bounced`, `email.complained`, `email.opened`, `email.clicked`, and put its signing secret in `RESEND_WEBHOOK_SECRET`. Bounces and spam complaints then stop all non-essential mail to that address automatically.

### Things to know

- **Passkeys belong to a domain.** A passkey made on a preview URL won't work on production and vice versa. Email codes always work.
- **Without `RESEND_API_KEY`** nothing is sent; emails are logged (visible in Admin → Email). Fine for previews.
- **Changing the schema:** edit `lib/db/schema.ts`, run `npm run db:generate`, commit the new file in `drizzle/`. The next deploy applies it.

## Email

### What goes out, and when

| Email | When | Can be turned off |
| --- | --- | --- |
| Sign-in code / link | Immediately, when asked | No |
| Welcome, new sign-in alert | Immediately | No |
| Study reminder | On the learner's study days, at the time they picked, in their time zone. Skipped if they already studied that day. | "Study reminders" |
| Your week | Monday morning (08:00–20:00 local), this week's lessons from their plan | "Your week" |
| Weekly summary | Monday morning, for learners without a plan who learned something that week | "Progress" |
| Chapter complete | When a project is finished | "Progress" |
| Come back | Once, 7–30 days after stopping mid-lesson; never more than every 14 days | "Come-back nudges" |
| Campaigns | Written and sent from Admin → Email → Campaigns | "New chapters" (news) |

Every optional email has a signed unsubscribe link and one-click unsubscribe headers. Addresses that hard-bounce or mark us as spam are suppressed for everything except sign-in codes; an admin can lift that from the learner's page.

### How sending works

Everything except sign-in codes goes through a queue (`email_queue`). A scheduler, the **tick**, decides what's due (reminders, plans, digests, nudges, scheduled campaigns), adds it to the queue with a de-duplication key, then sends what's due with retries (1, 2, 4, 8 minutes, then gives up and shows it as failed in Admin → Email → Queue). Because of the keys, running the tick more often never sends anything twice.

The tick runs from three places:

1. **Site traffic.** Every page load runs it in the background, at most once a minute across all servers (`EMAIL_TICK_ON_TRAFFIC=0` turns this off).
2. **Vercel Cron**, once a day (`vercel.json`). Vercel's Hobby plan only allows daily cron jobs. On Pro, change the schedule to `*/15 * * * *` so reminders are on time even when nobody is on the site.
3. **Any external scheduler** (cron-job.org, GitHub Actions, Upstash…): `GET https://your-domain.com/api/cron/tick` with `Authorization: Bearer $CRON_SECRET`, every 5–15 minutes.

Reminders are sent if the tick runs within 3 hours after the chosen time, so a quiet hour doesn't lose them; later than that, the day is skipped.

### Sending domain

In Resend, add and verify your domain (it gives you the SPF, DKIM and return-path DNS records to add). Use an address on that domain in `EMAIL_FROM`. Opens and clicks only show up if you enable tracking for the domain in Resend.

## In-app notifications

The bell in the header. It shows the same kinds of message as email, and learners choose each channel per kind on their account page (Email / In app).

| Notice | When | Switch |
| --- | --- | --- |
| Welcome, new sign-in | At sign-up; when a phone signs in a computer by QR code | Always on |
| Study reminder | Same rule as the email. Gone at the end of that day. | "Study reminders" |
| Your week | Monday morning. Gone after a week. | "Your week" |
| Weekly summary | Monday morning, learners without a plan. Gone after a week. | "Progress" |
| Chapter done | When a project is finished | "Progress" |
| Campaigns | When a campaign set to "In the app" goes out | The campaign's category |

Come-back nudges stay email-only: the bell can't reach someone who's away.

How it works:

- One row per learner per notice (`notifications`), with a de-duplication key like the email queue, so the scheduler can run as often as it likes.
- The bell checks every minute while the tab is visible, and right away when the tab gets focus or a chapter is finished. Anything new that arrives while someone is on the site also pops up in the corner for 8 seconds.
- Lesson pages have no bell and no pop-ups, so nothing interrupts a lesson.
- A campaign's bell notice shows the subject and preheader. A click opens the full message at `/notifications/<id>`, personalised when it was sent.
- Admin: a campaign can go by email, in the app, or both. Its page shows how many got it in the app and how many opened it there.
- The scheduler cleans up: read notices after 90 days, expired ones after 7, everything after 180.

## Saved code

Code typed into lesson cells, exercises and the playground is saved on the device, and to the account for signed-in learners, so it follows them to other devices.

- Each cell is one key (`<lesson id>:<hash of its starter code>`; the playground is `playground:notebook`). If an author changes a cell's starter code, old saves for it are simply not shown.
- **Newest edit wins**, by when the edit was made, key by key. A reset counts as an edit, so resetting on one device resets everywhere.
- **When it syncs:** at sign-in (a two-way merge), about a second after typing stops, when leaving the page, and when coming back to the tab (open editors update in place).
- **Shared computers:** if a different account signs in on a device, the code saved there for the previous account is cleared from the device first (it's on that account already) rather than merged into the new one.
- Limits: 100,000 characters per cell, about 2,000 cells per account.
- The playground shows where its code is: "Saved on this device" when signed out, "Saved to your account" when synced.

## How sign-in works

| Method | Flow |
| --- | --- |
| Email code | 6-digit code + one-tap link, 10-minute expiry, single use, 5 tries. Codes are stored as keyed hashes. New emails create an account. The link opens a "Continue" page and only signs in on a POST, because mail scanners open links too. |
| Passkey | WebAuthn discoverable credentials. A passkey button, plus passkey autofill in the email field. The browser's own "use a phone" option shows its QR code for cross-device passkeys. |
| Scan to sign in | A signed-out computer shows a QR code and a pairing code. A signed-in phone opens it, checks the code matches and approves with its passkey. Only the computer that asked (it holds a secret in a cookie) can claim the session. Two-minute expiry, single use. |

QR sign-in has the same limit as every "scan to log in" scheme: if someone tricks you into scanning a code from *their* computer, approving signs *them* in. That's why the phone shows which browser is asking, asks you to match the pairing code, only lasts two minutes, needs your passkey, and why every QR sign-in sends a "new sign-in" email with a link to sign that device out. The browser's own passkey QR ("use a phone or tablet") also checks that the phone is physically nearby over Bluetooth.

Sessions are random tokens in an httpOnly cookie; only their SHA-256 is stored. They last 30 days and slide while you use them. Every state-changing request checks it came from the same site. Sign-in endpoints are rate limited in the database, so limits hold across serverless instances.
