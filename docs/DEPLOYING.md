# Deploying learn.robotics to Vercel

A step-by-step guide, from an empty Vercel team to a live site with accounts and email. Allow about 20 minutes, most of it waiting for DNS if you add a custom domain.

You can stop after **step 2** and already have the whole course online. Steps 3–8 add accounts, progress sync, email and the admin dashboard.

## What gets deployed

| Part | Where it runs | Needs |
| --- | --- | --- |
| Home, journey and all 79 lesson pages | Static, prerendered at build time | Nothing |
| Python in lessons | In the learner's browser (Pyodide from the jsDelivr CDN) | Nothing |
| Sign-in, progress sync, saved code, plans, notifications | Vercel Functions (`app/api/*`) | A Postgres database, `AUTH_SECRET` |
| Emails (sign-in codes, reminders, campaigns) | Vercel Functions + Resend | `RESEND_API_KEY`, `EMAIL_FROM` |
| Email scheduler | Vercel Cron, once a day (`vercel.json`), plus site traffic | `CRON_SECRET` |

## Before you start

- [ ] You can see **guilyx/learn.robotics** on GitHub, and the Vercel GitHub app can access it.
- [ ] You can create projects in your Vercel team (e.g. Unchained Labs). If you can't, ask a team owner to raise your role.
- [ ] Optional: a domain you control (for passkeys and email, a stable domain is best).
- [ ] Optional: a [Resend](https://resend.com) account (to send emails).

## 1. Import the repository

1. Go to **[vercel.com/new](https://vercel.com/new)**.
2. In the scope switcher (top left), pick your team.
3. Find **guilyx/learn.robotics** and click **Import**.
   - Not listed? Click **Adjust GitHub App Permissions** and give Vercel access to the repository.
4. Leave every setting as it is:
   - **Framework preset:** Next.js (detected)
   - **Root directory:** `./`
   - **Build command:** leave the default. Vercel runs the repo's `vercel-build` script, which applies database migrations (once a database exists) and then runs `next build`.
   - **Environment variables:** none yet.
5. Click **Deploy**.

## 2. Check the first deployment

The build takes about a minute. When it's done, open the deployment URL and check:

- [ ] The home page shows the robot localizing itself in the hero.
- [ ] **Start the journey** → any lesson → visuals respond to dragging.
- [ ] A Python cell runs (the first run downloads Python, so give it a few seconds).

At this point the course works for everyone, and progress is kept in each learner's browser. Signing in doesn't work yet: that needs steps 3 and 4.

Every push to `main` now deploys to production; every other branch or pull request gets a preview URL.

## 3. Add a database (Neon)

1. In the project, open **Storage** → **Create Database** (or **Marketplace**) → **Neon**.
2. Create the database (any region close to your users; the free plan is fine to start) and **connect it to the project** for **Production**, **Preview** and **Development**.
3. Vercel adds `DATABASE_URL` (and a few related variables) to the project for you.

Use the pooled connection string that Neon provides as `DATABASE_URL`; the app connects with `prepare: false`, so transaction poolers work. Tables are created by the migrations in `drizzle/` on the next deploy.

## 4. Add the secrets

Generate two random secrets on your own machine:

```bash
openssl rand -base64 48
```

```bash
openssl rand -hex 32
```

Then go to **Settings → Environment Variables** and add these. Tick **Production** and **Preview**, and mark the secrets **Sensitive**.

| Variable | Value | Required? |
| --- | --- | --- |
| `AUTH_SECRET` | the output of `openssl rand -base64 48` | **Yes.** Sign-in refuses to work on Vercel without it (32+ characters). |
| `CRON_SECRET` | the output of `openssl rand -hex 32` | **Yes**, for the email scheduler. Vercel Cron sends it automatically. |
| `NEXT_PUBLIC_SITE_URL` | `https://your-domain` (or the production `*.vercel.app` URL) | **Yes**, before learners sign up. Passkeys are bound to this domain, and emails link to it. |
| `ADMIN_EMAILS` | your email, comma-separated for several | To open `/admin` |
| `RESEND_API_KEY` | from Resend (step 6) | To send emails |
| `EMAIL_FROM` | e.g. `learn.robotics <hello@your-domain>` | With Resend; must be on your verified domain |
| `RESEND_WEBHOOK_SECRET` | from the Resend webhook (step 6) | Optional: tracks deliveries, stops mail to bounced addresses |
| `EMAIL_TICK_ON_TRAFFIC` | `0` | Optional: set it only to stop page views from running the email scheduler |

## 5. Redeploy

Environment variables only apply to new deployments.

1. Open **Deployments**, click **⋯** on the latest production deployment → **Redeploy**.
2. Watch the build log: before `next build` you should see `db:migrate: up to date.` (with no database it says `skipping` instead).
3. When it's live, check:
   - [ ] **Sign in** → enter your email → the code arrives (by email with Resend; without Resend the code is only logged, see step 6).
   - [ ] Finish a lesson, open the site on another device, sign in: your progress is there.
   - [ ] With `ADMIN_EMAILS` set: `/admin` opens, and **Admin → System** shows the database, site URL, email and cron settings as set.

## 6. Email with Resend

Without `RESEND_API_KEY` nothing is sent, and emails are logged in **Admin → Email** instead. That's fine for previews, but in production nobody can receive a sign-in code, so new learners can't create accounts.

1. In Resend, **Domains → Add Domain**, then add the DNS records it shows (SPF, DKIM, return path) at your DNS provider. Wait until the domain says **Verified**.
2. **API Keys → Create API Key** (sending access is enough). Put it in `RESEND_API_KEY`.
3. Set `EMAIL_FROM` to an address on that domain.
4. Recommended: **Webhooks → Add Webhook** with the URL `https://your-domain/api/webhooks/resend` and these events: `email.delivered`, `email.bounced`, `email.complained`, `email.opened`, `email.clicked`. Copy its signing secret into `RESEND_WEBHOOK_SECRET`.
5. Redeploy (step 5).

## 7. Custom domain (optional)

1. **Settings → Domains → Add**, enter the domain, and add the DNS record Vercel shows.
2. Set `NEXT_PUBLIC_SITE_URL` to `https://that-domain` and redeploy.
3. Update the Resend webhook URL to the new domain.

Passkeys belong to one domain: a passkey created on a `*.vercel.app` URL won't work on your custom domain, and the reverse. Learners can always fall back to an email code. Move to the final domain before you invite people.

## 8. Email scheduler timing

`vercel.json` runs `/api/cron/tick` once a day as a backstop. Site traffic also runs the tick, at most once a minute. On the Hobby plan that's enough for a small audience.

For reminders on time even when the site is quiet:

- **Pro plan:** change the schedule in `vercel.json` to `*/15 * * * *` and push.
- **Any plan:** call `GET https://your-domain/api/cron/tick` every 5–15 minutes from an external scheduler (cron-job.org, a GitHub Action…) with the header `Authorization: Bearer <CRON_SECRET>`.

Running the tick more often never sends anything twice.

## Troubleshooting

| You see | Why | Fix |
| --- | --- | --- |
| Build fails while running migrations | `DATABASE_URL` is wrong or the database is asleep | Copy the pooled connection string from Neon again, then redeploy |
| Sign-in errors with "DATABASE_URL is not set" | No database connected | Step 3, then redeploy |
| Sign-in errors with "AUTH_SECRET must be set" | Secret missing or shorter than 32 characters | Step 4, then redeploy |
| "CRON_SECRET is not set" in the cron logs | Secret missing | Step 4, then redeploy |
| A passkey "isn't registered" or the browser refuses it | The passkey was made on another domain | Sign in with an email code, then add a passkey on this domain |
| Emails never arrive | No `RESEND_API_KEY`, unverified domain, or an address that bounced | Check **Admin → Email** and **Admin → System**; verify the domain in Resend |
| A lesson URL shows 404 right after adding it | Lesson pages are generated at build time | Redeploy after adding lessons |
| The first Python cell takes a while | Python and NumPy/Matplotlib download on first use | Normal: later cells are instant; the 20 s time limit only starts once the code runs |
| You can't create the project in your team | Your team role doesn't allow it | Ask a team owner to raise your role, or to import the repo |

## Updating the site

- Push to `main` → production deploys automatically.
- Open a pull request → Vercel comments with a preview URL.
- Schema change: edit `lib/db/schema.ts`, run `npm run db:generate`, commit the new files in `drizzle/`. The next deploy applies the migration before building.
- Before pushing content changes, run `npm run check:content` and `npm run build` locally.
