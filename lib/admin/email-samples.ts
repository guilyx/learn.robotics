import "server-only";
import { TEMPLATES, type Email, type TemplateName } from "@/lib/email/templates";
import { unsubscribeUrl } from "@/lib/email/send";
import { renderMarkdown } from "@/lib/email/markdown";
import { ALL_LESSONS } from "@/content/curriculum";

/** Every template name, as a tuple (for zod). */
export const TEMPLATE_NAMES = Object.keys(TEMPLATES) as [TemplateName, ...TemplateName[]];

type Info = { label: string; when: string; kind: "Transactional" | "Progress" | "Reminder" | "Plan" | "News" | "Other" };

/** Partial on purpose: a template added later still shows up (with a plain label) instead of breaking the build. */
const INFO: Partial<Record<TemplateName, Info>> = {
  signInCode: { label: "Sign-in code", when: "Someone asks for a code or magic link.", kind: "Transactional" },
  welcome: { label: "Welcome", when: "A new account is created.", kind: "Transactional" },
  newSignIn: { label: "New sign-in", when: "An account signs in on a new device.", kind: "Transactional" },
  chapterComplete: { label: "Chapter complete", when: "A learner finishes a chapter's project.", kind: "Progress" },
  weeklyDigest: { label: "Weekly digest", when: "Weekly cron, for learners active that week.", kind: "Progress" },
  comeBack: { label: "Come back", when: "Cron, after a week away mid-lesson.", kind: "Reminder" },
  studyPlan: { label: "Study plan", when: "A learner saves a plan, and Monday mornings (their time) while they have one.", kind: "Plan" },
  studyReminder: { label: "Study reminder", when: "At the learner's chosen time on study days, unless they've already studied.", kind: "Reminder" },
  campaign: { label: "Campaign", when: "Written and sent from Campaigns.", kind: "News" },
};

/** Templates with more than one shape get one gallery card per variant. */
const VARIANTS: Partial<Record<TemplateName, { id: string; label: string; when: string }[]>> = {
  studyPlan: [
    { id: "new", label: "new plan", when: "Right after a learner saves a plan and asks for it by email." },
    { id: "weekly", label: "your week", when: "Monday mornings in the learner's time zone, while they have a plan." },
  ],
};

export type GalleryItem = { key: string; template: TemplateName; variant?: string; label: string; when: string; kind: Info["kind"] };

/** One card per template (and per variant), in TEMPLATES order. */
export function galleryItems(): GalleryItem[] {
  return TEMPLATE_NAMES.flatMap((t): GalleryItem[] => {
    const info = templateInfo(t);
    const vs = VARIANTS[t];
    if (!vs) return [{ key: t, template: t, label: info.label, when: info.when, kind: info.kind }];
    return vs.map((v) => ({ key: `${t}:${v.id}`, template: t, variant: v.id, label: `${info.label} · ${v.label}`, when: v.when, kind: info.kind }));
  });
}

export const templateInfo = (name: string): Info =>
  INFO[name as TemplateName] ?? { label: name.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()), when: "", kind: "Other" };

/**
 * Render a template with realistic sample data. Links point at this site and the admin's own account.
 * Returns null for a template that has no sample yet.
 */
export function sampleEmail(name: TemplateName, origin: string, userId: string, variant?: string): Email | null {
  const learnUrl = `${origin}/learn`;
  const accountUrl = `${origin}/account`;
  switch (name) {
    case "signInCode":
      return TEMPLATES.signInCode({ code: "482913", link: `${origin}/auth/link?sample=1` });
    case "welcome":
      return TEMPLATES.welcome({ learnUrl, accountUrl });
    case "newSignIn":
      return TEMPLATES.newSignIn({
        agent: "Safari on iOS",
        method: "a passkey",
        when: new Date().toUTCString().replace(/:\d\d GMT$/, " UTC"),
        accountUrl,
      });
    case "chapterComplete":
      return TEMPLATES.chapterComplete({
        number: 3,
        title: "Forward kinematics",
        next: { title: "Inverse kinematics", url: `${origin}/learn/inverse-kinematics` },
        unsubscribeUrl: unsubscribeUrl(origin, userId, "progress"),
      });
    case "weeklyDigest":
      return TEMPLATES.weeklyDigest({
        done: 14,
        total: ALL_LESSONS.length,
        thisWeek: 3,
        next: { title: "Running it backwards", url: `${origin}/learn/inverse-kinematics/the-inverse-problem` },
        unsubscribeUrl: unsubscribeUrl(origin, userId, "progress"),
      });
    case "comeBack":
      return TEMPLATES.comeBack({
        lessonTitle: "Wheels, not legs",
        url: `${origin}/learn/kinematics/wheeled-robots`,
        unsubscribeUrl: unsubscribeUrl(origin, userId, "nudges"),
      });
    case "studyPlan": {
      const lesson = (i: number) => {
        const l = ALL_LESSONS[Math.min(i, ALL_LESSONS.length - 1)];
        return { title: l.lesson.title, minutes: l.lesson.minutes, url: `${origin}/learn/${l.chapter.slug}/${l.lesson.slug}`, project: l.lesson.kind === "project" };
      };
      const sessions = [
        { label: "Mon 21 Dec", minutes: 20, lessons: [lesson(8), lesson(9)] },
        { label: "Wed 23 Dec", minutes: 20, lessons: [lesson(10)] },
        { label: "Sat 26 Dec", minutes: 20, lessons: [lesson(11), lesson(12)] },
      ];
      const weekly = variant === "weekly";
      return TEMPLATES.studyPlan({
        kind: weekly ? "weekly" : "new",
        sessions: weekly ? sessions : [...sessions, { label: "Mon 28 Dec", minutes: 20, lessons: [lesson(13)] }],
        finishDate: "Fri 26 Mar",
        done: 8,
        total: ALL_LESSONS.length,
        lastWeek: weekly ? 3 : undefined,
        planUrl: `${origin}/plan`,
        unsubscribeUrl: weekly ? unsubscribeUrl(origin, userId, "plan") : undefined,
      });
    }
    case "studyReminder": {
      const l = ALL_LESSONS[Math.min(9, ALL_LESSONS.length - 1)];
      return TEMPLATES.studyReminder({
        name: "Ada",
        lesson: { title: l.lesson.title, chapter: `Chapter ${l.chapter.number}: ${l.chapter.title}`, minutes: l.lesson.minutes, url: `${origin}/learn/${l.chapter.slug}/${l.lesson.slug}` },
        sessionMinutes: 20,
        planUrl: `${origin}/plan`,
        unsubscribeUrl: unsubscribeUrl(origin, userId, "reminders"),
      });
    }
    case "campaign": {
      const body = renderMarkdown(
        "Hi {{first_name}},\n\nChapter 7 is live: **localization**, how a robot works out where it is. You'll *watch* a cloud of guesses collapse onto the real robot, then build one.\n\n- 3 short lessons, about 25 minutes\n- A project: Monte Carlo localization\n\n[[Start chapter 7|{{site}}/learn]]\n\nSee you there,\nlearn.robotics",
        { name: "Ada Lovelace", first_name: "Ada", email: "ada@example.com", site: origin },
      );
      return TEMPLATES.campaign({
        subject: "Chapter 7 is here: localization",
        preheader: "How a model decides what to look at.",
        html: body.html,
        text: body.text,
        unsubscribeUrl: unsubscribeUrl(origin, userId, "news"),
      });
    }
    default:
      return null;
  }
}
