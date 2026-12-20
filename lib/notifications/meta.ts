/**
 * What each kind of notification is, shared by the server and the bell.
 * Colours are palette roles (see docs/BRAND.md), so each kind reads the same everywhere.
 */

export const NOTIFICATION_KINDS = {
  reminder: { label: "Study reminder", color: "signal", icon: "clock" },
  week: { label: "Your week", color: "grad-ink", icon: "calendar" },
  digest: { label: "Weekly summary", color: "grad-ink", icon: "chart" },
  chapter: { label: "Chapter done", color: "good", icon: "check" },
  campaign: { label: "News", color: "data-a", icon: "spark" },
  welcome: { label: "Welcome", color: "violet", icon: "spark" },
  sign_in: { label: "Security", color: "data-b", icon: "key" },
} as const;

export type NotificationKind = keyof typeof NOTIFICATION_KINDS;

/** One notification as the browser sees it. */
export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href: string | null;
  createdAt: string;
  readAt: string | null;
};

/**
 * The rows of the settings grid, in the order learners see them. app: false means the
 * kind only exists as an email (nudges reach you while you're away; the bell can't).
 */
export const NOTIFY_SETTINGS = [
  { key: "reminders", label: "Study reminders", sub: "On your study days, at the time on your plan.", app: true },
  { key: "plan", label: "Your week", sub: "Monday morning: this week's lessons from your plan.", app: true },
  { key: "progress", label: "Progress", sub: "When you finish a chapter, plus a weekly summary while you're learning.", app: true },
  { key: "news", label: "New chapters & news", sub: "Occasional news when new content lands.", app: true },
  { key: "nudges", label: "Come-back nudges", sub: "One email if you've been away for a week mid-lesson.", app: false },
] as const;

export type NotifyKey = (typeof NOTIFY_SETTINGS)[number]["key"];
