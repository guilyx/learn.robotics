import "server-only";
import { HEX } from "@/lib/palette";
import { CHAPTERS } from "@/content/curriculum";

/**
 * Branded emails. Table layout + inline styles so they survive every mail client.
 * Emails always use the light "Whiteprint" palette: most clients don't honour dark-mode CSS reliably.
 */

const P = HEX.light;

export interface Email {
  subject: string;
  html: string;
  text: string;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout({
  preheader,
  body,
  footer,
}: {
  preheader: string;
  body: string;
  footer?: string;
}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>learn.robotics</title></head>
<body style="margin:0;padding:0;background:${P.bg};">
<span style="display:none!important;opacity:0;color:transparent;height:0;width:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${P.bg};padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
<tr><td style="padding:0 8px 20px;font:600 20px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${P.ink};letter-spacing:-0.3px;">learn<span style="color:${P.signal}">.</span>robotics</td></tr>
<tr><td style="background:${P.surface};border:1px solid ${P.line};border-radius:20px;padding:32px 28px;font:16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${P.ink2};">
${body}
</td></tr>
<tr><td style="padding:20px 8px 0;font:12px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${P.ink3};">
${footer ?? "You're getting this because someone used this address on learn.robotics."}
</td></tr>
</table></td></tr></table></body></html>`;
}

const h1 = (s: string) =>
  `<h1 style="margin:0 0 12px;font:600 24px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${P.ink};letter-spacing:-0.4px;">${s}</h1>`;
const p = (s: string) => `<p style="margin:0 0 16px;">${s}</p>`;
const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr><td style="background:${P.signal};border-radius:999px;"><a href="${esc(href)}" style="display:inline-block;padding:13px 26px;font:600 15px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${P.signalInk};text-decoration:none;">${esc(label)} &rarr;</a></td></tr></table>`;
const unsubFooter = (url: string, what: string) =>
  `You're getting ${what} because you have a learn.robotics account. <a href="${esc(url)}" style="color:${P.ink3};">Turn these off</a>.`;

/* ───────────── transactional ───────────── */

export function signInCode({ code, link }: { code: string; link: string }): Email {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${spaced} is your learn.robotics code`,
    text: `Your learn.robotics sign-in code is ${spaced}.\n\nOr open this link on the same device: ${link}\n\nIt expires in 10 minutes. If you didn't ask for it, you can ignore this email.`,
    html: layout({
      preheader: `Your code is ${spaced}. It expires in 10 minutes.`,
      body:
        h1("Your sign-in code") +
        p("Type this code where you asked for it:") +
        `<div style="margin:4px 0 22px;padding:16px 0;text-align:center;background:${P.surface2};border-radius:14px;font:600 34px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:6px;color:${P.ink};">${spaced}</div>` +
        p("Or sign in with one tap on this device:") +
        button(link, "Sign in to learn.robotics") +
        `<p style="margin:0;font-size:13px;color:${P.ink3};">The code and link expire in 10 minutes and work once. If you didn't ask for this, ignore this email; nobody can sign in without the code.</p>`,
    }),
  };
}

export function welcome({ learnUrl, accountUrl }: { learnUrl: string; accountUrl: string }): Email {
  return {
    subject: "Welcome to learn.robotics",
    text: `Welcome to learn.robotics.\n\nYour progress is now saved to your account, so you can pick up on any device.\n\nStart or continue: ${learnUrl}\n\nTip: add a passkey so next time you sign in with your fingerprint or face: ${accountUrl}`,
    html: layout({
      preheader: "Your progress now follows you to any device.",
      body:
        h1("Welcome aboard") +
        p("Your progress is now saved to your account, so you can pick up on your phone, laptop or anywhere else.") +
        p(`${CHAPTERS.length} chapters, each ending with something you build. Short lessons, real Python, simulations you can poke.`) +
        button(learnUrl, "Open your journey") +
        `<p style="margin:0;font-size:14px;color:${P.ink3};">Tip: <a href="${esc(accountUrl)}" style="color:${P.signal};">add a passkey</a> and next time you'll sign in with your fingerprint or face. No codes.</p>`,
    }),
  };
}

export function newSignIn({ agent, method, when, accountUrl }: { agent: string; method: string; when: string; accountUrl: string }): Email {
  return {
    subject: "New sign-in to learn.robotics",
    text: `New sign-in to your learn.robotics account.\n\nDevice: ${agent}\nMethod: ${method}\nWhen: ${when}\n\nIf this wasn't you, sign out other sessions: ${accountUrl}`,
    html: layout({
      preheader: `${agent}, ${when}`,
      body:
        h1("New sign-in") +
        p(`Your account was just signed in on <strong style="color:${P.ink};">${esc(agent)}</strong> using ${esc(method)}.`) +
        `<p style="margin:0 0 20px;font-size:14px;color:${P.ink3};">${esc(when)}</p>` +
        p("If that was you, there's nothing to do. If not, sign out the session from your account page.") +
        button(accountUrl, "Review sessions"),
    }),
  };
}

/* ───────────── progress (can be turned off) ───────────── */

export function chapterComplete({
  number,
  title,
  next,
  unsubscribeUrl,
}: {
  number: number;
  title: string;
  next?: { title: string; url: string };
  unsubscribeUrl: string;
}): Email {
  return {
    subject: `Chapter ${number} done: ${title}`,
    text: `You finished chapter ${number}, "${title}", project and all.${next ? `\n\nNext up: ${next.title}\n${next.url}` : ""}\n\nTurn off progress emails: ${unsubscribeUrl}`,
    html: layout({
      preheader: next ? `Next up: ${next.title}` : "That's the whole course. Well done.",
      body:
        `<p style="margin:0 0 8px;font:600 11px/1 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:${P.signal};">Chapter ${number} complete</p>` +
        h1(`You built it.`) +
        p(`You finished <strong style="color:${P.ink};">${esc(title)}</strong>, project and all.`) +
        (next ? p(`Next up: <strong style="color:${P.ink};">${esc(next.title)}</strong>.`) + button(next.url, "Keep going") : p("That was the last chapter. Well done.")),
      footer: unsubFooter(unsubscribeUrl, "progress emails"),
    }),
  };
}

export function weeklyDigest({
  done,
  total,
  thisWeek,
  next,
  unsubscribeUrl,
}: {
  done: number;
  total: number;
  thisWeek: number;
  next?: { title: string; url: string };
  unsubscribeUrl: string;
}): Email {
  const pct = Math.round((done / total) * 100);
  const bar = `<div style="margin:6px 0 22px;height:8px;background:${P.surface3};border-radius:99px;overflow:hidden;"><div style="height:8px;width:${pct}%;background:${P.signal};border-radius:99px;"></div></div>`;
  return {
    subject: thisWeek ? `${thisWeek} lesson${thisWeek === 1 ? "" : "s"} this week` : "Your week on learn.robotics",
    text: `This week: ${thisWeek} lesson(s). Overall: ${done} of ${total} (${pct}%).${next ? `\n\nNext: ${next.title}\n${next.url}` : ""}\n\nTurn off progress emails: ${unsubscribeUrl}`,
    html: layout({
      preheader: `${done} of ${total} done (${pct}%).`,
      body:
        h1(thisWeek ? `${thisWeek} lesson${thisWeek === 1 ? "" : "s"} this week` : "Your week") +
        p(`You've finished <strong style="color:${P.ink};">${done} of ${total}</strong> lessons and projects.`) +
        bar +
        (next ? p(`Next up: <strong style="color:${P.ink};">${esc(next.title)}</strong>. About ten minutes.`) + button(next.url, "Continue") : ""),
      footer: unsubFooter(unsubscribeUrl, "progress emails"),
    }),
  };
}

export function comeBack({ lessonTitle, url, unsubscribeUrl }: { lessonTitle: string; url: string; unsubscribeUrl: string }): Email {
  return {
    subject: "Ten minutes, one lesson?",
    text: `You were in the middle of "${lessonTitle}". It takes about ten minutes to finish.\n\n${url}\n\nTurn off these reminders: ${unsubscribeUrl}`,
    html: layout({
      preheader: `Pick up "${lessonTitle}" where you left off.`,
      body:
        h1("Pick up where you left off") +
        p(`You were in the middle of <strong style="color:${P.ink};">${esc(lessonTitle)}</strong>. Your place is saved, so it's about ten minutes to finish.`) +
        button(url, "Continue the lesson"),
      footer: unsubFooter(unsubscribeUrl, "the occasional reminder"),
    }),
  };
}

/* ───────────── plans + reminders ───────────── */

type PlanLesson = { title: string; minutes: number; url: string; project?: boolean };
type PlanSession = { label: string; minutes: number; lessons: PlanLesson[] };

const sessionsHtml = (sessions: PlanSession[]) =>
  sessions
    .map(
      (s) =>
        `<tr><td style="padding:12px 0;border-top:1px solid ${P.line};vertical-align:top;width:92px;font:600 13px/1.4 -apple-system,Helvetica,Arial,sans-serif;color:${P.ink};">${esc(s.label)}<div style="font-weight:400;color:${P.ink3};">${s.minutes} min</div></td><td style="padding:12px 0;border-top:1px solid ${P.line};font-size:14px;line-height:1.5;">${s.lessons
          .map((l) => `<a href="${esc(l.url)}" style="color:${P.ink};text-decoration:none;">${l.project ? "★ " : ""}${esc(l.title)}</a> <span style="color:${P.ink3};">· ${l.minutes} min</span>`)
          .join("<br>")}</td></tr>`,
    )
    .join("");
const sessionsText = (sessions: PlanSession[]) =>
  sessions.map((s) => `${s.label} (${s.minutes} min)\n${s.lessons.map((l) => `  - ${l.title} (${l.minutes} min)`).join("\n")}`).join("\n\n");

/** A study plan: sent when the learner asks, and as "your week" every Monday. */
export function studyPlan({
  kind,
  sessions,
  finishDate,
  done,
  total,
  lastWeek,
  planUrl,
  unsubscribeUrl,
}: {
  kind: "new" | "weekly";
  sessions: PlanSession[];
  finishDate: string | null;
  done: number;
  total: number;
  /** lessons finished in the last 7 days (weekly only) */
  lastWeek?: number;
  planUrl: string;
  unsubscribeUrl?: string;
}): Email {
  const lessons = sessions.reduce((n, s) => n + s.lessons.length, 0);
  const subject =
    kind === "new"
      ? "Your learn.robotics plan"
      : sessions.length
        ? `Your week: ${sessions.length} session${sessions.length === 1 ? "" : "s"}, ${lessons} lesson${lessons === 1 ? "" : "s"}`
        : "Your week on learn.robotics";
  const intro =
    kind === "new"
      ? "Here's your plan. Each session fits the time you picked, in course order. If you miss a day, nothing breaks: next week's plan picks up from where you are."
      : `${lastWeek ? `Last week you finished ${lastWeek} lesson${lastWeek === 1 ? "" : "s"}. ` : ""}Here's this week, based on where you are now.`;
  return {
    subject,
    text: `${intro}\n\n${sessionsText(sessions)}\n\n${finishDate ? `At this pace you'll finish on ${finishDate}. ` : ""}Progress: ${done} of ${total}.\n\nChange your plan: ${planUrl}${unsubscribeUrl ? `\nStop plan emails: ${unsubscribeUrl}` : ""}`,
    html: layout({
      preheader: finishDate ? `At this pace you finish on ${finishDate}.` : intro,
      body:
        `<p style="margin:0 0 8px;font:600 11px/1 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:${P.signal};">${kind === "new" ? "Your plan" : "This week"}</p>` +
        h1(kind === "new" ? "Ten minutes at a time adds up" : esc(subject)) +
        p(intro) +
        (sessions.length
          ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;">${sessionsHtml(sessions)}</table>`
          : p("Nothing scheduled this week.")) +
        (finishDate ? p(`At this pace you'll finish the course on <strong style="color:${P.ink};">${esc(finishDate)}</strong>. You've done ${done} of ${total}.`) : "") +
        button(planUrl, kind === "new" ? "Open your plan" : "Start this week"),
      footer: unsubscribeUrl ? unsubFooter(unsubscribeUrl, "plan emails") : undefined,
    }),
  };
}

/** The reminder at the time the learner picked. */
export function studyReminder({
  name,
  lesson,
  sessionMinutes,
  planUrl,
  unsubscribeUrl,
}: {
  name?: string | null;
  lesson: { title: string; chapter: string; minutes: number; url: string };
  sessionMinutes: number;
  planUrl: string;
  unsubscribeUrl: string;
}): Email {
  const hi = name ? `${esc(name)}, it's` : "It's";
  return {
    subject: `Your ${sessionMinutes} minutes: ${lesson.title}`,
    text: `${name ? `${name}, it's` : "It's"} time for today's session (${sessionMinutes} min).\n\nNext up: ${lesson.title} (${lesson.chapter}, ${lesson.minutes} min)\n${lesson.url}\n\nChange the time or days: ${planUrl}\nStop reminders: ${unsubscribeUrl}`,
    html: layout({
      preheader: `Next up: ${lesson.title}, ${lesson.minutes} minutes.`,
      body:
        h1(`${hi} learning time`) +
        p(`You set aside ${sessionMinutes} minutes for today. Next up:`) +
        `<div style="margin:0 0 20px;padding:16px 18px;background:${P.surface2};border-radius:14px;"><div style="font:600 17px/1.3 -apple-system,Helvetica,Arial,sans-serif;color:${P.ink};">${esc(lesson.title)}</div><div style="font-size:13px;color:${P.ink3};margin-top:4px;">${esc(lesson.chapter)} · ${lesson.minutes} min</div></div>` +
        button(lesson.url, "Start the lesson") +
        `<p style="margin:0;font-size:13px;color:${P.ink3};"><a href="${esc(planUrl)}" style="color:${P.ink3};">Change the time or days</a></p>`,
      footer: unsubFooter(unsubscribeUrl, "study reminders you set up"),
    }),
  };
}

/** Admin-written campaign. Body is already rendered from the safe markdown. */
const CATEGORY_WORDS: Record<string, string> = {
  news: "news from learn.robotics",
  progress: "progress emails",
  plan: "plan emails",
  reminders: "study reminders",
  nudges: "the occasional reminder",
};

export function campaign({
  subject,
  preheader,
  html,
  text,
  unsubscribeUrl,
  category = "news",
}: {
  subject: string;
  preheader: string;
  html: string;
  text: string;
  unsubscribeUrl?: string;
  category?: string;
}): Email {
  return {
    subject,
    text: `${text}${unsubscribeUrl ? `\n\n--\nTurn off these emails: ${unsubscribeUrl}` : ""}`,
    html: layout({
      preheader: preheader || subject,
      body: html,
      footer: unsubscribeUrl ? unsubFooter(unsubscribeUrl, CATEGORY_WORDS[category] ?? "these emails") : undefined,
    }),
  };
}

export const TEMPLATES = { signInCode, welcome, newSignIn, chapterComplete, weeklyDigest, comeBack, studyPlan, studyReminder, campaign } as const;
export type TemplateName = keyof typeof TEMPLATES;
