# Roadmap

- **Phase 1 (done):** the content and the learning experience.
- **Phase 2 (done):** accounts, database, email and admin, mostly as planned below. Setup and deploy steps: [SETUP.md](SETUP.md). Not built yet from this plan: project submissions and email open tracking.

## Phase 2: accounts, database, email, admin

### Database

- **Postgres on Vercel** (Neon via the Vercel Marketplace) with **Drizzle ORM** and migrations in the repo.
- Tables:
  - `users` (id, email, email_verified_at, level, role, created_at)
  - `passkeys` (id, user_id, credential_id, public_key, counter, transports, device_type, backed_up, created_at, last_used_at)
  - `sessions` (id, user_id, expires_at, user_agent)
  - `progress` (user_id, lesson_id, completed_at, last_step)
  - `code_saves` (user_id, key, code, updated_at)
  - `project_submissions` (user_id, chapter, code, passed_tests, submitted_at)
  - `step_events` (user_id, lesson_id, step, event, at) for drop-off analytics
  - `email_events` (user_id, template, sent_at, opened_at)
- `lib/progress.ts` keeps its hooks and starts syncing to `/api/progress`. On first sign-in, local progress is merged into the account.

### Sign-in: email + passkeys + QR

1. **Register an email.** We send a 6-digit code (and a magic link) to verify it.
2. **Create a passkey** right after verification (WebAuthn via SimpleWebAuthn). No passwords anywhere.
3. **Sign in with the passkey** on that device.
4. **QR sign-in on a new computer:**
   - Built in: WebAuthn's cross-device ("hybrid") flow already shows a QR code when you pick "use a phone", so a passkey on your phone signs you in on any laptop.
   - Our own "Scan to sign in": the desktop shows a QR with a one-time token, the phone (already signed in) scans it and approves with its passkey, and the desktop session is created (short polling or SSE, token expires in 2 minutes, single use).
5. Fallback: email code if a passkey isn't available.

### Email (Resend + React Email)

- Transactional: verification code, welcome, new device signed in.
- Learning nudges: "chapter complete", weekly progress summary, gentle re-engagement after 7 days away.
- Every non-transactional email has one-click unsubscribe. Sends scheduled with Vercel Cron.

### Admin dashboard (`/admin`, role-gated)

- Learners: sign-ups, active learners, level split.
- Content funnel: completion and drop-off **per step** of every lesson, so weak steps are easy to find.
- Projects: submissions and pass rates per milestone.
- Email: sends, opens, unsubscribes.
- Content status: which lessons exist and pass `npm run check:content`.

## Later

- Project submissions with pass rates per milestone in the admin.
- Web push for the bell's notices (the notifications table and per-kind switches are ready for a third channel).
- Placement quiz to suggest a start chapter.
- Spaced-repetition review cards built from each lesson's quizzes.
- Shareable project showcase pages.
