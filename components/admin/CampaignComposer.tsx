"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import type { Audience, Channel, EmailCategory } from "@/lib/db/schema";
import { CHAPTERS, type Level } from "@/content/curriculum";
import { AUDIENCE_LEVELS, CATEGORIES, CATEGORY_INFO, audienceSummary, levelName } from "@/lib/admin/email-meta";
import { Card } from "./ui";
import { EmailPreview } from "./EmailPreview";
import { LocalTime } from "./LocalTime";
import { KindIcon } from "@/components/notifications/parts";

export type ComposerInitial = {
  id: string | null;
  name: string;
  subject: string;
  preheader: string;
  body: string;
  category: EmailCategory;
  channels: Channel[];
  audience: Audience;
  status: "draft" | "scheduled";
  scheduledAt: string | null;
  updatedAt: string | null;
};

type Preview = { subject: string; preheader: string; html: string; text: string; recipients: number; appRecipients: number; channels: Channel[]; audience: string };

/* ───────────── audience form ───────────── */

type AudienceForm = {
  levels: string[];
  activity: "any" | "active" | "inactive";
  activeDays: string;
  inactiveDays: string;
  joined: boolean;
  joinedDays: string;
  progress: "any" | "notStarted" | "finished";
  chapter: string;
};

const fromAudience = (a: Audience): AudienceForm => ({
  levels: a.levels ?? [],
  activity: a.activeWithinDays ? "active" : a.inactiveForDays ? "inactive" : "any",
  activeDays: String(a.activeWithinDays ?? 14),
  inactiveDays: String(a.inactiveForDays ?? 30),
  joined: Boolean(a.joinedWithinDays),
  joinedDays: String(a.joinedWithinDays ?? 30),
  progress: a.notStarted ? "notStarted" : a.finishedChapter ? "finished" : "any",
  chapter: a.finishedChapter ?? CHAPTERS[0].slug,
});

const dayCount = (s: string) => Math.max(1, Math.min(3650, Math.floor(Number(s)) || 1));

const toAudience = (f: AudienceForm): Audience => {
  const a: Audience = {};
  if (f.levels.length) a.levels = AUDIENCE_LEVELS.filter((l) => f.levels.includes(l));
  if (f.activity === "active") a.activeWithinDays = dayCount(f.activeDays);
  if (f.activity === "inactive") a.inactiveForDays = dayCount(f.inactiveDays);
  if (f.joined) a.joinedWithinDays = dayCount(f.joinedDays);
  if (f.progress === "notStarted") a.notStarted = true;
  if (f.progress === "finished") a.finishedChapter = f.chapter;
  return a;
};

/* ───────────── helpers ───────────── */

async function api<T = Record<string, unknown>>(url: string, body?: unknown, method = "POST"): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

const pad = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

const input =
  "w-full rounded-xl border border-line-strong bg-surface px-3.5 text-[15px] text-ink outline-none transition placeholder:text-ink-3/70 focus:border-signal";
const smallNum =
  "h-8 w-16 rounded-lg border border-line-strong bg-surface px-2 text-center font-mono text-sm text-ink outline-none focus:border-signal disabled:opacity-50";
const btn = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-medium transition disabled:opacity-50";
const btnLine = clsx(btn, "border border-line-strong text-ink-2 hover:border-ink-3 hover:text-ink");
const btnPrimary = clsx(btn, "bg-signal font-semibold text-signal-ink hover:brightness-110");

const LEVEL_DOT: Record<Level | "unset", string> = { explorer: "bg-explorer", builder: "bg-builder", researcher: "bg-researcher", unset: "bg-line-strong" };

const SNIPPETS = [
  { label: "Bold", text: "**bold**" },
  { label: "Link", text: "[link text](https://)" },
  { label: "Button", text: "\n\n[[Button label|https://]]\n\n" },
  { label: "List", text: "\n\n- First\n- Second\n\n" },
  { label: "{{first_name}}", text: "{{first_name}}" },
];

/* ───────────── composer ───────────── */

export function CampaignComposer({ initial, adminEmail }: { initial: ComposerInitial; adminEmail: string }) {
  const router = useRouter();
  const [createdId, setCreatedId] = useState<string | null>(null);
  const id = initial.id ?? createdId;
  const scheduled = initial.status === "scheduled";

  const [name, setName] = useState(initial.name);
  const [subject, setSubject] = useState(initial.subject);
  const [preheader, setPreheader] = useState(initial.preheader);
  const [body, setBody] = useState(initial.body);
  const [category, setCategory] = useState<EmailCategory>(initial.category);
  const [channels, setChannels] = useState<Channel[]>(initial.channels.length ? initial.channels : ["email"]);
  const toggleChannel = (c: Channel) => setChannels((cur) => (cur.includes(c) ? (cur.length > 1 ? cur.filter((x) => x !== c) : cur) : (["email", "app"] as const).filter((x) => x === c || cur.includes(x))));
  const [aud, setAud] = useState<AudienceForm>(() => fromAudience(initial.audience));
  const setA = (patch: Partial<AudienceForm>) => setAud((a) => ({ ...a, ...patch }));

  const payload = useMemo(
    () => ({ name, subject, preheader, body, category, channels, audience: toAudience(aud) }),
    [name, subject, preheader, body, category, channels, aud],
  );
  const json = JSON.stringify(payload);
  const [saved, setSaved] = useState(json);
  const dirty = json !== saved;

  /* live preview + recipient count */
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(true);
  useEffect(() => {
    const ctl = new AbortController();
    setPreviewing(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/campaigns/${id ?? "new"}/preview`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: json,
          signal: ctl.signal,
        });
        const data = (await res.json().catch(() => ({}))) as Preview & { error?: string };
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        setPreview(data);
        setPreviewError(null);
        setPreviewing(false);
      } catch (e) {
        if (ctl.signal.aborted) return;
        setPreviewError((e as Error).message);
        setPreviewing(false);
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [json, id]);

  /* don't lose edits by accident */
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /* actions */
  type Busy = null | "save" | "test" | "schedule" | "send" | "unschedule" | "delete";
  const [busy, setBusy] = useState<Busy>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [panel, setPanel] = useState<null | "schedule" | "send" | "delete">(null);
  const [when, setWhen] = useState("");
  const [tz, setTz] = useState("");

  async function save(): Promise<string> {
    if (id && !dirty) return id;
    if (!id) {
      const r = await api<{ id: string }>("/api/admin/campaigns", payload);
      setCreatedId(r.id);
      setSaved(json);
      return r.id;
    }
    await api(`/api/admin/campaigns/${id}`, payload, "PATCH");
    setSaved(json);
    return id;
  }

  async function act(kind: Exclude<Busy, null>, fn: () => Promise<string | void>) {
    setBusy(kind);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ ok: true, text });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const goTo = (cid: string) => {
    if (!initial.id) router.replace(`/admin/email/campaigns/${cid}`);
    router.refresh();
  };

  const onSave = () =>
    act("save", async () => {
      const cid = await save();
      goTo(cid);
      return "Saved.";
    });

  const onTest = () =>
    act("test", async () => {
      const r = await api<{ status: string }>(`/api/admin/campaigns/${id ?? "new"}/test`, payload);
      const bell = channels.includes("app") ? " A copy is in your bell too." : "";
      if (r.status === "app") return "Test is in your bell (top right of the site).";
      return r.status === "sent" ? `Test sent to ${adminEmail}.${bell}` : `Test logged (no RESEND_API_KEY). It's in the email log for ${adminEmail}.${bell}`;
    });

  const openSchedule = () => {
    const d = initial.scheduledAt ? new Date(initial.scheduledAt) : new Date(Date.now() + 86_400_000);
    if (!initial.scheduledAt) d.setHours(9, 0, 0, 0);
    setWhen(toLocalInput(d));
    setTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setPanel("schedule");
    setMsg(null);
  };

  const onSchedule = () =>
    act("schedule", async () => {
      const at = new Date(when);
      if (!when || Number.isNaN(at.getTime())) throw new Error("Pick a date and time.");
      const cid = await save();
      await api(`/api/admin/campaigns/${cid}/schedule`, { at: at.toISOString() });
      setPanel(null);
      goTo(cid);
      return `Scheduled for ${at.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.`;
    });

  const onSend = () =>
    act("send", async () => {
      const cid = await save();
      await api(`/api/admin/campaigns/${cid}/send`);
      setPanel(null);
      setSaved(json);
      router.replace(`/admin/email/campaigns/${cid}`);
      router.refresh();
    });

  const onUnschedule = () =>
    act("unschedule", async () => {
      await api(`/api/admin/campaigns/${id}/cancel`);
      router.refresh();
      return "Unscheduled. It's a draft again.";
    });

  const onDelete = () =>
    act("delete", async () => {
      await api(`/api/admin/campaigns/${id}`, undefined, "DELETE");
      setSaved(json);
      router.push("/admin/email/campaigns");
      router.refresh();
    });

  const byEmail = channels.includes("email");
  const inApp = channels.includes("app");
  const recipients = preview ? (byEmail ? preview.recipients : 0) : null;
  const appRecipients = preview ? (inApp ? preview.appRecipients : 0) : null;
  const reachNone = recipients === 0 && appRecipients === 0;
  const reachText =
    recipients === null || appRecipients === null
      ? "everyone who matches"
      : [byEmail && `${plural(recipients, "learner")} by email`, inApp && `${plural(appRecipients, "learner")} in the app`].filter(Boolean).join(" and ");
  const ready = subject.trim() !== "" && body.trim() !== "";
  const info = CATEGORY_INFO[category];

  /* body editor inserts */
  const area = useRef<HTMLTextAreaElement>(null);
  const insert = (snippet: string) => {
    const el = area.current;
    if (!el) return setBody((b) => b + snippet);
    const { selectionStart: s, selectionEnd: e } = el;
    const next = body.slice(0, s) + snippet + body.slice(e);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + snippet.length, s + snippet.length);
    });
  };

  return (
    <div className="grid gap-3 xl:grid-cols-2">
      <div className="min-w-0 space-y-3">
        <Card title="Message" subtitle="What learners will read">
          <div className="space-y-4">
            <Field label="Name" hint="Only admins see this." htmlFor="campaign-name">
              <input
                id="campaign-name"
                aria-describedby="campaign-name-hint"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                placeholder="December: chapter 7 launch"
                className={clsx(input, "h-11")}
              />
            </Field>
            <Field label="Subject" count={subject.length} soft={60} max={200} htmlFor="campaign-subject">
              <input
                id="campaign-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={200}
                placeholder="Chapter 7 is here: attention"
                className={clsx(input, "h-11")}
              />
            </Field>
            <Field
              label="Preheader"
              hint="The grey line after the subject in most inboxes."
              count={preheader.length}
              soft={100}
              max={200}
              htmlFor="campaign-preheader"
            >
              <input
                id="campaign-preheader"
                aria-describedby="campaign-preheader-hint"
                value={preheader}
                onChange={(e) => setPreheader(e.target.value)}
                maxLength={200}
                placeholder="How a model decides what to look at."
                className={clsx(input, "h-11")}
              />
            </Field>
            <fieldset>
              <legend className="text-sm font-medium text-ink">Send it</legend>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(
                  [
                    ["email", "By email"],
                    ["app", "In the app"],
                  ] as const
                ).map(([c, label]) => {
                  const on = channels.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleChannel(c)}
                      title={on && channels.length === 1 ? "Keep at least one" : undefined}
                      className={clsx(
                        "inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] font-medium transition",
                        on ? "border-ink bg-ink text-bg" : "border-line-strong text-ink-2 hover:border-ink-3 hover:text-ink",
                      )}
                    >
                      <span aria-hidden>{on ? "✓" : "+"}</span>
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-ink-3">
                {channels.length === 2
                  ? "An email, and a notice in the bell that opens the full message on the site."
                  : channels[0] === "app"
                    ? "Only in the bell: no email goes out. Good for small news."
                    : "Only by email."}
              </p>
            </fieldset>
            <Field label="Category" htmlFor="campaign-category">
              <select id="campaign-category" value={category} onChange={(e) => setCategory(e.target.value as EmailCategory)} className={clsx(input, "h-11")}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_INFO[c].label}
                    {CATEGORY_INFO[c].switch ? ` · “${CATEGORY_INFO[c].switch}” switch` : " · no opt-out"}
                  </option>
                ))}
              </select>
              <p
                className={clsx(
                  "mt-2 rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed",
                  category === "transactional" ? "bg-bad/8 text-bad" : "bg-surface-2 text-ink-2",
                )}
              >
                {info.switch ? (
                  <>
                    Learners who switched off <span className="font-medium text-ink">“{info.switch}”</span> in their settings won&apos;t get it (by email, in the app, or both, per switch), and the email
                    footer&apos;s unsubscribe link turns that switch off. {info.hint}
                  </>
                ) : (
                  <>
                    <span aria-hidden>⚠ </span>
                    {info.hint}
                  </>
                )}
              </p>
            </Field>
            <div>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <label htmlFor="campaign-body" className="text-sm font-medium text-ink">
                  Body
                </label>
                <div className="flex flex-wrap gap-1" aria-label="Insert">
                  {SNIPPETS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => insert(s.text)}
                      className="rounded-md border border-line px-2 py-0.5 font-mono text-[11px] text-ink-3 transition hover:border-line-strong hover:text-ink"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                id="campaign-body"
                ref={area}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={14}
                spellCheck
                className={clsx(input, "mt-2 min-h-64 resize-y py-3 font-mono text-[13px] leading-relaxed")}
              />
              <CheatSheet />
            </div>
          </div>
        </Card>

        <Card title="Audience" subtitle="Every choice narrows it. Leave everything open to reach all learners.">
          <div className="space-y-5">
            <fieldset>
              <legend className="text-sm font-medium text-ink">Level</legend>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {AUDIENCE_LEVELS.map((l) => {
                  const on = aud.levels.includes(l);
                  return (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setA({ levels: on ? aud.levels.filter((x) => x !== l) : [...aud.levels, l] })}
                      className={clsx(
                        "inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] font-medium transition",
                        on ? "border-ink bg-ink text-bg" : "border-line-strong text-ink-2 hover:border-ink-3 hover:text-ink",
                      )}
                    >
                      <span className={clsx("size-2 rounded-full", LEVEL_DOT[l])} aria-hidden />
                      {levelName(l)}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-ink-3">{aud.levels.length ? "Only the levels picked." : "None picked: every level."}</p>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-medium text-ink">Activity</legend>
              <div className="mt-2 space-y-2">
                <Radio name="activity" checked={aud.activity === "any"} onChange={() => setA({ activity: "any" })}>
                  Anyone, active or not
                </Radio>
                <Radio name="activity" checked={aud.activity === "active"} onChange={() => setA({ activity: "active" })}>
                  Active in the last{" "}
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    aria-label="Active within days"
                    value={aud.activeDays}
                    onChange={(e) => setA({ activeDays: e.target.value, activity: "active" })}
                    className={smallNum}
                  />{" "}
                  days
                </Radio>
                <Radio name="activity" checked={aud.activity === "inactive"} onChange={() => setA({ activity: "inactive" })}>
                  Away for at least{" "}
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    aria-label="Inactive for days"
                    value={aud.inactiveDays}
                    onChange={(e) => setA({ inactiveDays: e.target.value, activity: "inactive" })}
                    className={smallNum}
                  />{" "}
                  days
                </Radio>
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-medium text-ink">Joined</legend>
              <label className="mt-2 flex min-h-8 flex-wrap items-center gap-2 text-sm text-ink-2">
                <input type="checkbox" checked={aud.joined} onChange={(e) => setA({ joined: e.target.checked })} className="size-4 accent-signal" />
                Only people who joined in the last{" "}
                <input
                  type="number"
                  min={1}
                  max={3650}
                  aria-label="Joined within days"
                  value={aud.joinedDays}
                  onChange={(e) => setA({ joinedDays: e.target.value, joined: true })}
                  className={smallNum}
                />{" "}
                days
              </label>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-medium text-ink">Progress</legend>
              <div className="mt-2 space-y-2">
                <Radio name="progress" checked={aud.progress === "any"} onChange={() => setA({ progress: "any" })}>
                  Anyone
                </Radio>
                <Radio name="progress" checked={aud.progress === "notStarted"} onChange={() => setA({ progress: "notStarted" })}>
                  Hasn&apos;t finished a lesson yet
                </Radio>
                <Radio name="progress" checked={aud.progress === "finished"} onChange={() => setA({ progress: "finished" })}>
                  Finished{" "}
                  <select
                    aria-label="Chapter"
                    value={aud.chapter}
                    onChange={(e) => setA({ chapter: e.target.value, progress: "finished" })}
                    className="h-8 max-w-[15rem] min-w-0 truncate rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink outline-none focus:border-signal"
                  >
                    {CHAPTERS.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        Chapter {c.number}: {c.title}
                      </option>
                    ))}
                  </select>{" "}
                  <span className="text-ink-3">(its project)</span>
                </Radio>
              </div>
            </fieldset>

            <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-xs leading-relaxed text-ink-3">
              Always left out of the email: addresses that aren&apos;t verified and addresses suppressed after a bounce or spam report.
              {info.switch ? <> Anyone who switched off “{info.switch}” misses it on that channel (email, app, or both).</> : null} Admins are included, so you get a
              copy.
            </p>
          </div>
        </Card>
      </div>

      <div className="min-w-0 space-y-3">
        <Card
          title={scheduled ? "Scheduled" : "Send"}
          subtitle={
            scheduled && initial.scheduledAt ? (
              <>
                Goes out <LocalTime iso={initial.scheduledAt} />. Edits you save go with it.
              </>
            ) : (
              "Test it on yourself first."
            )
          }
        >
          <div className={clsx("flex flex-wrap items-end gap-x-10 gap-y-3 transition-opacity", previewing && "opacity-50")} aria-live="polite">
            {byEmail && (
              <div>
                <p className="font-mono text-4xl font-semibold tracking-tight text-ink tabular-nums">{recipients === null ? "—" : recipients.toLocaleString("en")}</p>
                <p className="mt-1 text-sm text-ink-2">by email</p>
              </div>
            )}
            {inApp && (
              <div>
                <p className="font-mono text-4xl font-semibold tracking-tight text-ink tabular-nums">{appRecipients === null ? "—" : appRecipients.toLocaleString("en")}</p>
                <p className="mt-1 text-sm text-ink-2">in the app</p>
              </div>
            )}
          </div>
          <p className="mt-2 text-sm text-ink-3">
            Learners who match: {audienceSummary(payload.audience)}
            {byEmail && inApp ? ". The two counts differ when someone has switched off one of them." : "."}
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={onSave} disabled={busy !== null || (!!id && !dirty)} className={btnLine}>
              {busy === "save" ? "Saving…" : !id ? "Save draft" : dirty ? "Save changes" : "Saved"}
            </button>
            <button
              type="button"
              onClick={onTest}
              disabled={busy !== null || !ready}
              className={btnLine}
              title={ready ? undefined : "Add a subject and a message first"}
            >
              {busy === "test" ? "Sending…" : "Send test to me"}
            </button>
            <button type="button" onClick={openSchedule} disabled={busy !== null || !ready} className={btnLine}>
              {scheduled ? "Reschedule…" : "Schedule…"}
            </button>
            <button
              type="button"
              onClick={() => {
                setPanel("send");
                setMsg(null);
              }}
              disabled={busy !== null || !ready || reachNone}
              className={btnPrimary}
            >
              Send now
            </button>
          </div>

          {panel === "schedule" && (
            <Panel onClose={() => setPanel(null)}>
              <label className="block text-sm font-medium text-ink" htmlFor="campaign-when">
                Send at
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  id="campaign-when"
                  type="datetime-local"
                  value={when}
                  min={toLocalInput(new Date())}
                  onChange={(e) => setWhen(e.target.value)}
                  className={clsx(input, "h-10 w-auto font-mono text-sm")}
                />
                <button type="button" onClick={onSchedule} disabled={busy !== null || !when} className={btnPrimary}>
                  {busy === "schedule" ? "Scheduling…" : scheduled ? "Reschedule" : "Schedule"}
                </button>
              </div>
              <p className="mt-2 text-xs text-ink-3">
                Your time zone: <span className="text-ink-2">{tz || "local"}</span>. The scheduler picks it up on its next run after that time
                {dirty ? ". Unsaved edits are saved first." : "."}
              </p>
            </Panel>
          )}

          {panel === "send" && (
            <Panel onClose={() => setPanel(null)} tone="signal">
              <p className="text-sm text-ink">
                Send <span className="font-semibold">“{subject}”</span> to <span className="font-semibold">{reachText}</span> now?
              </p>
              <p className="mt-1 text-xs text-ink-3">
                {inApp && "It appears in their bell straight away. "}
                {byEmail && "The first 200 emails go out right away, the rest on the next scheduler runs. "}
                It can&apos;t be recalled.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={onSend} disabled={busy !== null || previewing} className={btnPrimary}>
                  {busy === "send" ? "Sending…" : "Send now"}
                </button>
                <button type="button" onClick={() => setPanel(null)} className={btnLine}>
                  Not yet
                </button>
              </div>
            </Panel>
          )}

          {panel === "delete" && (
            <Panel onClose={() => setPanel(null)} tone="bad">
              <p className="text-sm text-ink">Delete this draft? This can&apos;t be undone.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={onDelete} disabled={busy !== null} className={clsx(btn, "border border-bad text-bad hover:bg-bad/8")}>
                  {busy === "delete" ? "Deleting…" : "Delete draft"}
                </button>
                <button type="button" onClick={() => setPanel(null)} className={btnLine}>
                  Keep it
                </button>
              </div>
            </Panel>
          )}

          {msg && (
            <p role="status" className={clsx("mt-3 text-sm", msg.ok ? "text-good" : "text-bad")}>
              <span aria-hidden>{msg.ok ? "✓ " : "✗ "}</span>
              {msg.text}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-ink-3">
            <span>
              {dirty ? (
                <span className="text-ink-2">Unsaved changes</span>
              ) : initial.updatedAt && id ? (
                <>
                  Saved <LocalTime iso={initial.updatedAt} zone={false} />
                </>
              ) : (
                "Not saved yet"
              )}
            </span>
            {scheduled && (
              <button type="button" onClick={onUnschedule} disabled={busy !== null} className="underline-offset-2 hover:text-ink hover:underline">
                {busy === "unschedule" ? "Unscheduling…" : "Unschedule (back to draft)"}
              </button>
            )}
            {id && !scheduled && (
              <button
                type="button"
                onClick={() => {
                  setPanel("delete");
                  setMsg(null);
                }}
                disabled={busy !== null}
                className="underline-offset-2 hover:text-bad hover:underline"
              >
                Delete draft
              </button>
            )}
          </div>
        </Card>

        {inApp && (
          <Card title="In the app" subtitle="How it shows in the bell. A click opens the full message on the site.">
            <div className="rounded-2xl border border-line-strong bg-surface-2 p-1.5">
              <div className="flex items-start gap-3 rounded-xl px-3 py-2.5">
                <KindIcon kind="campaign" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] leading-snug font-semibold text-ink">{preview?.subject || subject || "Your subject"}</span>
                  <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-ink-3">
                    {preview?.preheader || preheader || "Your preheader shows here: write one, it's the line people read first."}
                  </span>
                  <span className="mt-1 block text-[11.5px] text-ink-3">just now · News</span>
                </span>
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-signal" aria-hidden />
              </div>
            </div>
          </Card>
        )}

        <Card title={byEmail ? "Preview" : "The message"} subtitle={`As ${adminEmail} would get it: {{name}} and the unsubscribe link are filled in for you.`}>
          <EmailPreview
            subject={preview?.subject ?? subject}
            preheader={preview?.preheader ?? preheader}
            html={preview?.html ?? ""}
            text={preview?.text ?? ""}
            loading={previewing}
            error={previewError}
          />
        </Card>
      </div>
    </div>
  );
}

/* ───────────── bits ───────────── */

function Field({
  label,
  hint,
  count,
  soft,
  max,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  count?: number;
  soft?: number;
  max?: number;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
          {label}
        </label>
        {count !== undefined && soft !== undefined && (
          <span
            aria-hidden
            className={clsx("font-mono text-[11px] tabular-nums", count > soft ? "text-grad-ink" : "text-ink-3")}
            title={`Inboxes usually show about ${soft} characters`}
          >
            {count}/{soft}
            {max && count > soft ? ` (max ${max})` : ""}
          </span>
        )}
      </div>
      <div className="mt-1.5">{children}</div>
      {hint && (
        <p id={`${htmlFor}-hint`} className="mt-1 text-xs text-ink-3">
          {hint}
        </p>
      )}
    </div>
  );
}

function Radio({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex min-h-8 flex-wrap items-center gap-2 text-sm text-ink-2">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="size-4 accent-signal" />
      {children}
    </label>
  );
}

function Panel({ children, onClose, tone }: { children: ReactNode; onClose: () => void; tone?: "signal" | "bad" }) {
  return (
    <div
      className={clsx(
        "relative mt-4 rounded-2xl border p-4 pr-10",
        tone === "signal" ? "border-signal/40 bg-signal/6" : tone === "bad" ? "border-bad/40 bg-bad/6" : "border-line-strong bg-surface-2",
      )}
    >
      {children}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink"
      >
        ×
      </button>
    </div>
  );
}

const SHEET: [string, string][] = [
  ["**bold**", "bold"],
  ["*italic*", "italic"],
  ["[text](https://…)", "link"],
  ["- item", "bullet list, one per line"],
  ["[[Label|https://…]]", "button, on its own paragraph"],
  ["{{first_name}} {{name}}", "their name, or “there”"],
  ["{{email}} {{site}}", "their address, the site URL"],
  ["{{next_lesson}} {{next_lesson_url}}", "their next lesson and its link"],
  ["{{progress}}", "e.g. “12 of 44”"],
  ["blank line", "new paragraph"],
];

function CheatSheet() {
  return (
    <details className="group mt-2" open>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs text-ink-3 select-none hover:text-ink-2">
        <span className="transition group-open:rotate-90" aria-hidden>
          ›
        </span>
        Formatting
      </summary>
      <div className="mt-2 rounded-xl bg-surface-2 px-3.5 py-3 text-xs">
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1">
          {SHEET.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-ink">{k}</dt>
              <dd className="text-ink-3">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-ink-3">Variables work in the subject, preheader and body. Anything else is shown as typed.</p>
      </div>
    </details>
  );
}
