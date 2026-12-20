/**
 * Database schema (Postgres, via Drizzle).
 * Run `npm run db:generate` after editing to create a migration in ./drizzle.
 */

import { bigserial, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export type EmailPrefs = {
  /** progress emails: chapter complete, weekly digest */
  progress: boolean;
  /** gentle nudges after a week away */
  nudges: boolean;
  /** occasional news about new chapters (and admin campaigns) */
  news: boolean;
  /** study reminders at the time the learner picked */
  reminders?: boolean;
  /** "your week" plan email on Monday mornings */
  plan?: boolean;
};

export const DEFAULT_EMAIL_PREFS: Required<EmailPrefs> = { progress: true, nudges: true, news: true, reminders: true, plan: true };

/** Older rows predate some keys: fill them in. */
export const prefsOf = (p: EmailPrefs | null | undefined): Required<EmailPrefs> => ({ ...DEFAULT_EMAIL_PREFS, ...(p ?? {}) });

/**
 * In-app notification switches (the bell). Same categories as email, minus nudges: a
 * "come back" note only makes sense where you'd see it while away, so it stays email-only.
 */
export type AppPrefs = { progress: boolean; news: boolean; reminders: boolean; plan: boolean };
export const DEFAULT_APP_PREFS: AppPrefs = { progress: true, news: true, reminders: true, plan: true };
export const appPrefsOf = (p: Partial<AppPrefs> | null | undefined): AppPrefs => ({ ...DEFAULT_APP_PREFS, ...(p ?? {}) });

/** Where something can reach a learner. */
export type Channel = "email" | "app";

/** A learner's study rhythm. days: 0 = Sunday … 6 = Saturday. reminderTime: "HH:MM" local, or null. */
export type StudyPlan = { days: number[]; minutes: number; reminderTime: string | null; startedAt: number };

/** What every email is, for preferences and unsubscribe. transactional mail ignores preferences. */
export type EmailCategory = "transactional" | "progress" | "nudges" | "news" | "reminders" | "plan";

/* ───────────── people ───────────── */

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  /** explorer | builder | researcher */
  level: text("level"),
  /** learner | admin */
  role: text("role").notNull().default("learner"),
  emailVerifiedAt: ts("email_verified_at"),
  emailPrefs: jsonb("email_prefs").$type<EmailPrefs>().notNull().default(DEFAULT_EMAIL_PREFS),
  appPrefs: jsonb("app_prefs").$type<Partial<AppPrefs>>().notNull().default(DEFAULT_APP_PREFS),
  theme: text("theme"),
  /** IANA time zone from the browser, e.g. "Europe/Paris"; used for reminders and plans */
  timezone: text("timezone"),
  studyPlan: jsonb("study_plan").$type<StudyPlan>(),
  /** set when an address hard-bounces or marks us as spam: only transactional mail goes out after that */
  emailSuppressedAt: ts("email_suppressed_at"),
  emailSuppressedReason: text("email_suppressed_reason"),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastSeenAt: ts("last_seen_at"),
  lastNudgeAt: ts("last_nudge_at"),
});

/** WebAuthn credentials ("passkeys"). id is the credential id (base64url). */
export const passkeys = pgTable(
  "passkeys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull().default(0),
    transports: jsonb("transports").$type<string[]>().notNull().default([]),
    deviceType: text("device_type"),
    backedUp: boolean("backed_up").notNull().default(false),
    name: text("name").notNull().default("Passkey"),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastUsedAt: ts("last_used_at"),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)],
);

/** Sessions. id is sha256(token); the token itself only lives in the cookie. */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    userAgent: text("user_agent"),
    /** how this session was created: email | passkey | qr */
    method: text("method").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** One-time sign-in codes and magic links sent by email (stored hashed). */
export const authCodes = pgTable(
  "auth_codes",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    linkHash: text("link_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: ts("expires_at").notNull(),
    consumedAt: ts("consumed_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("auth_codes_email_idx").on(t.email), index("auth_codes_link_idx").on(t.linkHash)],
);

/** WebAuthn challenges, keyed by an id kept in an httpOnly cookie. */
export const challenges = pgTable("challenges", {
  id: text("id").primaryKey(),
  challenge: text("challenge").notNull(),
  userId: text("user_id"),
  /** register | authenticate */
  purpose: text("purpose").notNull(),
  expiresAt: ts("expires_at").notNull(),
});

/**
 * "Scan to sign in": a desktop shows a QR code, a signed-in phone approves it.
 * Only the desktop that holds the secret (in its cookie) can claim the session.
 */
export const qrLogins = pgTable("qr_logins", {
  id: text("id").primaryKey(),
  secretHash: text("secret_hash").notNull(),
  /** short code shown on both screens so the phone user can check they match */
  pairCode: text("pair_code").notNull(),
  /** pending | approved | claimed | denied */
  status: text("status").notNull().default("pending"),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  desktopAgent: text("desktop_agent"),
  createdAt: ts("created_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  approvedAt: ts("approved_at"),
  claimedAt: ts("claimed_at"),
});

/* ───────────── learning ───────────── */

export const progress = pgTable(
  "progress",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    completedAt: ts("completed_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
);

/** Where the learner was last (for "continue"), one row per user. */
export const learnerState = pgTable("learner_state", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  last: jsonb("last").$type<{ id: string; step: number; at: number } | null>(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/**
 * Code learners typed into exercises and the playground, so it follows them across devices.
 * key: "<lesson id>:<hash of the starter code>" for lesson cells, "playground:notebook" for the
 * playground (JSON). updatedAt is when the learner made the edit (last write wins); syncedAt is
 * when the server got it (for "what changed since"). deleted marks a reset, so it spreads too.
 */
export const codeSaves = pgTable(
  "code_saves",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    code: text("code").notNull(),
    deleted: boolean("deleted").notNull().default(false),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    syncedAt: ts("synced_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] }), index("code_saves_synced_idx").on(t.userId, t.syncedAt)],
);

/** Step-level learning events, for the admin funnel. anonId covers signed-out learners. */
export const events = pgTable(
  "events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id"),
    anonId: text("anon_id"),
    lessonId: text("lesson_id").notNull(),
    step: integer("step").notNull().default(0),
    /** step_view | lesson_complete */
    kind: text("kind").notNull(),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [index("events_lesson_idx").on(t.lessonId, t.kind), index("events_at_idx").on(t.at)],
);

/* ───────────── email + infra ───────────── */

/** Every email we send (or log in development), for the admin email view. */
export const emails = pgTable(
  "emails",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    to: text("to").notNull(),
    template: text("template").notNull(),
    subject: text("subject").notNull(),
    /** sent | logged | failed */
    status: text("status").notNull(),
    providerId: text("provider_id"),
    error: text("error"),
    category: text("category"),
    campaignId: text("campaign_id"),
    /** filled in by Resend webhooks */
    deliveredAt: ts("delivered_at"),
    openedAt: ts("opened_at"),
    clickedAt: ts("clicked_at"),
    bouncedAt: ts("bounced_at"),
    complainedAt: ts("complained_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("emails_created_idx").on(t.createdAt), index("emails_provider_idx").on(t.providerId), index("emails_campaign_idx").on(t.campaignId)],
);

/**
 * The outbox. Everything that isn't a sign-in code goes through here: reminders, plans,
 * digests, nudges, campaigns. A worker (the "tick") sends what's due, with retries.
 * dedupeKey makes scheduling idempotent, e.g. "reminder:<user>:2026-12-21".
 */
export const emailQueue = pgTable(
  "email_queue",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    to: text("to").notNull(),
    template: text("template").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    category: text("category").notNull(),
    sendAt: ts("send_at").notNull().defaultNow(),
    /** queued | sending | sent | failed | skipped | cancelled */
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    dedupeKey: text("dedupe_key").unique(),
    campaignId: text("campaign_id"),
    emailId: text("email_id"),
    lockedAt: ts("locked_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("email_queue_due_idx").on(t.status, t.sendAt), index("email_queue_campaign_idx").on(t.campaignId)],
);

/** Audience for a campaign. Every field narrows it; empty = all learners who allow the category. */
export type Audience = {
  levels?: string[];
  /** seen in the last N days */
  activeWithinDays?: number;
  /** not seen for at least N days */
  inactiveForDays?: number;
  /** finished this chapter's project */
  finishedChapter?: string;
  /** hasn't finished any lesson yet */
  notStarted?: boolean;
  /** signed up within the last N days */
  joinedWithinDays?: number;
};

/** One-off emails written in the admin (announcements, new chapters…). */
export const campaigns = pgTable("campaigns", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  subject: text("subject").notNull(),
  preheader: text("preheader").notNull().default(""),
  /** light markdown: paragraphs, **bold**, *italic*, [links](https://…), "- " lists, [[Button label|https://…]], {{name}} */
  body: text("body").notNull().default(""),
  audience: jsonb("audience").$type<Audience>().notNull().default({}),
  category: text("category").notNull().default("news"),
  /** email, the in-app bell, or both */
  channels: jsonb("channels").$type<Channel[]>().notNull().default(["email"]),
  /** draft | scheduled | sending | sent | cancelled */
  status: text("status").notNull().default("draft"),
  scheduledAt: ts("scheduled_at"),
  sentAt: ts("sent_at"),
  recipients: integer("recipients").notNull().default(0),
  /** learners who got it in the app (the bell) */
  appRecipients: integer("app_recipients").notNull().default(0),
  createdBy: text("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/* ───────────── in-app notifications ───────────── */

/**
 * The bell. One row per learner per thing worth knowing: reminders, "your week", chapter
 * done, campaigns, security. dedupeKey makes producers idempotent (like the email queue).
 * Rows past expiresAt are hidden (a reminder means nothing the next day) and cleaned up later.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** welcome | sign_in | chapter | reminder | week | digest | campaign */
    kind: text("kind").notNull(),
    /** an EmailCategory: which switch controls it ("transactional" = always on) */
    category: text("category").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    /** where a click goes: a site path like /learn/… or /notifications/<id> */
    href: text("href"),
    /** a longer message in the campaign markdown, already personalised; shown on /notifications/<id> */
    content: text("content"),
    campaignId: text("campaign_id"),
    dedupeKey: text("dedupe_key").unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    readAt: ts("read_at"),
    expiresAt: ts("expires_at"),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt), index("notifications_campaign_idx").on(t.campaignId)],
);

/** Fixed-window rate limits. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: ts("window_start").notNull(),
  count: integer("count").notNull().default(0),
});

