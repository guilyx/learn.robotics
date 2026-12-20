/**
 * Labels and small helpers for the email platform screens. No server imports, so client
 * components (the campaign composer) and server pages share one vocabulary.
 */
import type { Audience, EmailCategory } from "@/lib/db/schema";
import { CHAPTERS, LEVELS, type Level } from "@/content/curriculum";

/** Every category, in the order the composer offers them. Transactional goes last on purpose. */
export const CATEGORIES = ["news", "progress", "plan", "reminders", "nudges", "transactional"] as const satisfies readonly EmailCategory[];

/** What each category is, and which learner switch turns it off. */
export const CATEGORY_INFO: Record<EmailCategory, { label: string; switch: string | null; hint: string }> = {
  news: { label: "News", switch: "New chapters", hint: "Announcements and new content. The usual choice for a campaign." },
  progress: { label: "Progress", switch: "Progress", hint: "Chapter-complete mail and the weekly digest use this switch." },
  plan: { label: "Plan", switch: "Your week", hint: "The Monday “your week” email uses this switch." },
  reminders: { label: "Reminders", switch: "Study reminders", hint: "The reminder at a learner's chosen time uses this switch." },
  nudges: { label: "Nudges", switch: "Come-back nudges", hint: "The one-off nudge after a week away uses this switch." },
  transactional: {
    label: "Transactional",
    switch: null,
    hint: "Ignores email preferences and has no unsubscribe link. Only for account or security notices everyone must get.",
  },
};

export const categoryLabel = (c: string) => CATEGORY_INFO[c as EmailCategory]?.label ?? c;

/** Templates that go through the queue (sign-in codes and welcome mail are sent directly). */
export const QUEUE_TEMPLATES = ["campaign", "studyReminder", "studyPlan", "weeklyDigest", "comeBack", "chapterComplete"] as const;
export const QUEUE_STATUSES = ["queued", "sending", "sent", "failed", "skipped", "cancelled"] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];

export const CAMPAIGN_STATUSES = ["draft", "scheduled", "sending", "sent", "cancelled"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
/** Statuses where the message and audience can still change. */
export const EDITABLE: readonly string[] = ["draft", "scheduled"];

/** "unset" is the audience's spelling of "hasn't picked a level yet". */
export const AUDIENCE_LEVELS = [...(Object.keys(LEVELS) as Level[]), "unset"] as const;
export const levelName = (l: string) => (l === "unset" ? "Not picked yet" : (LEVELS[l as Level]?.label ?? l));

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** One readable line per audience, e.g. "Explorer or Builder · active in the last 14 days". */
export function audienceSummary(a: Audience | null | undefined): string {
  if (!a) return "All learners";
  const parts: string[] = [];
  if (a.levels?.length) parts.push(a.levels.map(levelName).join(" or "));
  if (a.activeWithinDays) parts.push(`active in the last ${days(a.activeWithinDays)}`);
  if (a.inactiveForDays) parts.push(`away for ${days(a.inactiveForDays)}+`);
  if (a.joinedWithinDays) parts.push(`joined in the last ${days(a.joinedWithinDays)}`);
  if (a.notStarted) parts.push("hasn't finished a lesson");
  if (a.finishedChapter) {
    const ch = CHAPTERS.find((c) => c.slug === a.finishedChapter);
    parts.push(ch ? `finished chapter ${ch.number}` : "finished a chapter");
  }
  return parts.length ? parts.join(" · ") : "All learners";
}

/** Drop empty fields so stored audiences stay small and comparable. */
export function cleanAudience(a: Audience): Audience {
  const out: Audience = {};
  if (a.levels?.length) out.levels = [...new Set(a.levels)];
  if (a.activeWithinDays) out.activeWithinDays = a.activeWithinDays;
  if (a.inactiveForDays) out.inactiveForDays = a.inactiveForDays;
  if (a.joinedWithinDays) out.joinedWithinDays = a.joinedWithinDays;
  if (a.notStarted) out.notStarted = true;
  if (a.finishedChapter) out.finishedChapter = a.finishedChapter;
  return out;
}
