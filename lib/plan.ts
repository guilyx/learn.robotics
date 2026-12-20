/**
 * Study plans: turn "I can do 20 minutes on Mon, Wed, Sat" into a dated schedule.
 * Pure functions, used by the /plan page and by the plan + reminder emails.
 */
import { ALL_LESSONS, CHAPTERS, LEVELS, type Level } from "@/content/curriculum";

export type Rhythm = { days: number[]; minutes: number; reminderTime: string | null };

export const DEFAULT_RHYTHM: Rhythm = { days: [1, 3, 5], minutes: 20, reminderTime: "19:00" };
export const MINUTE_OPTIONS = [10, 20, 30, 45, 60] as const;
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export type PlannedLesson = {
  id: string;
  href: string;
  title: string;
  minutes: number;
  kind: "lesson" | "project";
  chapterNumber: number;
  chapterTitle: string;
};
export type Session = { date: string; weekday: number; minutes: number; lessons: PlannedLesson[] };
export type Plan = { sessions: Session[]; finishDate: string | null; remainingLessons: number; remainingMinutes: number };

/* ───────────── dates as plain "YYYY-MM-DD" (no time zones inside the planner) ───────────── */

const parse = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
};
const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fmt(parse(d) + n * 86_400_000);
export const weekdayOf = (d: string) => new Date(parse(d)).getUTCDay();

/** ISO week id like "2026-W52", for "one plan email per week". */
export function isoWeek(d: string) {
  const t = new Date(parse(d));
  const day = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((t.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** "Mon 21 Dec" */
export function shortDate(d: string) {
  const t = new Date(parse(d));
  return `${DAY_NAMES[t.getUTCDay()]} ${t.getUTCDate()} ${t.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
}

/** Local date, weekday and minutes-since-midnight for an IANA time zone. Falls back to UTC. */
export function localParts(timeZone: string | null | undefined, now = new Date()) {
  let tz = timeZone || "UTC";
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, weekday: weekdayOf(date), minutes: Number(parts.hour) * 60 + Number(parts.minute), timeZone: tz };
}

export const timeToMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/* ───────────── the planner ───────────── */

/**
 * Lessons still to do, in course order. Starts at the learner's level's suggested chapter,
 * but never skips a chapter they've already begun.
 */
export function remainingLessons(completed: Set<string> | Record<string, unknown>, level: Level | null): PlannedLesson[] {
  const done = completed instanceof Set ? completed : new Set(Object.keys(completed));
  const startSlug = LEVELS[level ?? "explorer"].start;
  const startIdx = ALL_LESSONS.findIndex((l) => l.chapter.slug === startSlug);
  const firstTouched = ALL_LESSONS.findIndex((l) => done.has(l.id));
  const from = firstTouched >= 0 ? Math.min(startIdx, firstTouched) : startIdx;
  return ALL_LESSONS.slice(Math.max(0, from))
    .filter((l) => !done.has(l.id))
    .map((l) => ({
      id: l.id,
      href: `/learn/${l.chapter.slug}/${l.lesson.slug}`,
      title: l.lesson.title,
      minutes: l.lesson.minutes,
      kind: l.lesson.kind,
      chapterNumber: l.chapter.number,
      chapterTitle: l.chapter.title,
    }));
}

/**
 * Fill each study day with lessons up to the session length (a little over is fine; a lesson
 * longer than the whole session, like a project, gets a session to itself).
 */
export function buildPlan({
  rhythm,
  completed,
  level,
  today,
  maxSessions = 400,
}: {
  rhythm: Rhythm;
  completed: Set<string> | Record<string, unknown>;
  level: Level | null;
  /** local "YYYY-MM-DD" */
  today: string;
  maxSessions?: number;
}): Plan {
  const queue = remainingLessons(completed, level);
  const remainingMinutes = queue.reduce((s, l) => s + l.minutes, 0);
  const days = new Set(rhythm.days.filter((d) => d >= 0 && d <= 6));
  const budget = Math.max(5, rhythm.minutes);
  const sessions: Session[] = [];
  if (!days.size || !queue.length) return { sessions, finishDate: null, remainingLessons: queue.length, remainingMinutes };

  let date = today;
  let i = 0;
  for (let guard = 0; i < queue.length && sessions.length < maxSessions && guard < 3000; guard++, date = addDays(date, 1)) {
    const weekday = weekdayOf(date);
    if (!days.has(weekday)) continue;
    const lessons: PlannedLesson[] = [];
    let used = 0;
    while (i < queue.length && (lessons.length === 0 || used + queue[i].minutes <= budget * 1.2)) {
      lessons.push(queue[i]);
      used += queue[i].minutes;
      i++;
    }
    sessions.push({ date, weekday, minutes: used, lessons });
  }
  return {
    sessions,
    finishDate: i >= queue.length && sessions.length ? sessions[sessions.length - 1].date : null,
    remainingLessons: queue.length,
    remainingMinutes,
  };
}

/** Sessions grouped by ISO week, for display and the weekly email. */
export function byWeek(sessions: Session[]) {
  const weeks: { week: string; start: string; sessions: Session[] }[] = [];
  for (const s of sessions) {
    const w = isoWeek(s.date);
    const last = weeks[weeks.length - 1];
    if (last && last.week === w) last.sessions.push(s);
    else weeks.push({ week: w, start: s.date, sessions: [s] });
  }
  return weeks;
}

export const chapterCount = CHAPTERS.length;
