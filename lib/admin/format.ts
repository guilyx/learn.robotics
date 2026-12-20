/**
 * Formatting for the admin dashboard. Dates are shown in UTC so every admin sees the same day
 * boundaries as the charts (which group by UTC day).
 */

export const DAY = 24 * 60 * 60 * 1000;

const nf = new Intl.NumberFormat("en");
export const fmtInt = (n: number) => nf.format(Math.round(n));

/** 0.4231 → "42%" (or "42.3%" with digits=1). */
export const fmtPct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-20" (UTC). */
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** "20 Dec" from a day key. */
export function shortDay(key: string) {
  const [, m, d] = key.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** "20 Dec 2026" */
export function fmtDate(d: Date | null | undefined) {
  if (!d) return "—";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "20 Dec, 14:03" (UTC) */
export function fmtDateTime(d: Date | null | undefined) {
  if (!d) return "—";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", then a date. */
export function timeAgo(d: Date | null | undefined, now = Date.now()) {
  if (!d) return "never";
  const s = Math.max(0, (now - d.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return fmtDate(d);
}

/** The last `n` UTC day keys, oldest first, ending today. */
export function lastDays(n: number, now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: n }, (_, i) => dayKey(new Date(today - (n - 1 - i) * DAY)));
}

/** Start of the UTC day `n - 1` days ago, i.e. the first instant covered by lastDays(n). */
export function startOfDays(n: number, now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (n - 1) * DAY);
}
