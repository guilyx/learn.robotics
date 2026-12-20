import Link from "next/link";
import { ACTS, ACT_ORDER, ALL_LESSONS, CHAPTERS, actNumeral } from "@/content/curriculum";
import { HeroRobot } from "@/components/home/HeroRobot";
import { LevelPicker } from "@/components/journey/LevelPicker";
import { C } from "@/lib/palette";

const METHOD = [
  {
    n: "01",
    title: "Concept",
    body: "One idea at a time, in plain words. No wall of jargon, no 40-minute videos.",
    glyph: (
      <svg viewBox="0 0 40 40" className="size-10" fill="none">
        <circle cx="20" cy="20" r="13" stroke={C.lineStrong} strokeDasharray="3 4" />
        <path d="M20 7a13 13 0 0 1 12.4 9" stroke={C.signal} strokeWidth="2" strokeLinecap="round" />
        <path d="M30 13.5l2.4 2.5 1.6-3.2" stroke={C.signal} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="20" cy="20" r="4.5" fill={C.signal} />
      </svg>
    ),
  },
  {
    n: "02",
    title: "Explore",
    body: "Drag arms, nudge robots and break simulations until the idea clicks.",
    glyph: (
      <svg viewBox="0 0 40 40" className="size-10" fill="none">
        <path d="M8 32h10" stroke={C.lineStrong} strokeWidth="2" strokeLinecap="round" />
        <path d="M13 28l5-15 12 6" stroke={C.lineStrong} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="13" cy="28" r="2.2" fill={C.ink3} />
        <circle cx="30" cy="19" r="3.6" fill={C.signal} />
        <path d="M32 9a12 12 0 0 1 3 7" stroke={C.grad} strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    n: "03",
    title: "Practice",
    body: "Quick checks and real Python that runs right in your browser. Nothing to install.",
    glyph: (
      <svg viewBox="0 0 40 40" className="size-10" fill="none">
        <rect x="6" y="9" width="28" height="22" rx="4" stroke={C.lineStrong} strokeWidth="2" />
        <path d="M12 17l4 3-4 3" stroke={C.signal} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M19 24h8" stroke={C.ink3} strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    n: "04",
    title: "Build",
    body: "Every chapter ends with a project: a robot behaviour you write, test and understand.",
    glyph: (
      <svg viewBox="0 0 40 40" className="size-10" fill="none">
        <rect x="9" y="11" width="22" height="16" rx="5" stroke={C.lineStrong} strokeWidth="2" />
        <circle cx="16" cy="19" r="2.2" fill={C.signal} />
        <circle cx="24" cy="19" r="2.2" fill={C.signal} />
        <path d="M20 11V6.5" stroke={C.lineStrong} strokeWidth="2" strokeLinecap="round" />
        <circle cx="20" cy="5.5" r="1.8" fill={C.a} />
        <path d="M13 27v5M27 27v5" stroke={C.lineStrong} strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
];

export default function Home() {
  return (
    <main>
      {/* ── hero ── */}
      <section className="relative overflow-hidden">
        <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_70%_40%,black,transparent_70%)]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pt-16 pb-20 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:pt-24">
          <div className="animate-fade-up">
            <p className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-surface/80 px-3 py-1.5 text-xs text-ink-2">
              <span className="size-1.5 rounded-full bg-signal animate-pulse-dot" />
              {CHAPTERS.length} chapters · {ALL_LESSONS.filter((l) => l.lesson.kind === "lesson").length} lessons · {CHAPTERS.length} projects
            </p>
            <h1 className="mt-6 text-[2.75rem] leading-[1.02] font-semibold tracking-[-0.035em] text-balance text-ink sm:text-7xl">
              Understand robots by <span className="display text-signal italic">building</span> them.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink-2 sm:text-xl">
              A hands-on journey from &ldquo;what even is a robot?&rdquo; to machines that drive, grasp, walk, fly and
              learn. Every idea is a simulation you can poke. Every chapter ends with a robot you program.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link
                href="/learn"
                className="flex h-13 items-center gap-2 rounded-full bg-signal px-7 text-[15px] font-semibold text-signal-ink transition hover:brightness-110"
              >
                Start the journey <span aria-hidden>→</span>
              </Link>
              <Link
                href="/playground"
                className="flex h-13 items-center rounded-full border border-line-strong px-6 text-[15px] font-medium text-ink-2 transition hover:border-ink-3 hover:text-ink"
              >
                Open the playground
              </Link>
            </div>
          </div>

          <div className="relative animate-fade-up [animation-delay:150ms]">
            <div className="absolute -inset-10 -z-10 rounded-full bg-signal/[0.06] blur-3xl" />
            <div className="overflow-hidden rounded-[2rem] border border-line bg-surface p-2">
              <div className="overflow-hidden rounded-[1.6rem] bg-surface">
                <HeroRobot />
              </div>
            </div>
            <p className="mt-3 text-center text-sm text-ink-3">
              A real particle filter, finding this robot right now in your browser. You&apos;ll build one in chapter 7.
            </p>
          </div>
        </div>
      </section>

      {/* ── levels ── */}
      <section className="mx-auto max-w-6xl px-5 pt-16 sm:px-8">
        <div className="mb-8 max-w-2xl">
          <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">Your level</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Where are you <span className="display text-signal italic">starting</span> from?
          </h2>
          <p className="mt-3 text-lg text-ink-2">
            Same lessons, three depths. Pick one and every lesson opens the right sections for you. Switch any time.
          </p>
        </div>
        <LevelPicker navigate />
      </section>

      {/* ── method ── */}
      <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
        <div className="mb-10 max-w-2xl">
          <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">How it works</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Four beats, <span className="display text-signal italic">every</span> chapter.
          </h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {METHOD.map((m) => (
            <div key={m.n} className="card p-6">
              <div className="flex items-center justify-between">
                {m.glyph}
                <span className="font-mono text-xs text-ink-3">{m.n}</span>
              </div>
              <p className="mt-6 text-lg font-semibold text-ink">{m.title}</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{m.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── curriculum ── */}
      <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">The journey</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Four acts, <span className="display text-signal italic">one</span> story.
            </h2>
          </div>
          <Link href="/learn" className="text-sm font-medium text-ink-2 transition hover:text-ink">
            See the full map →
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ACT_ORDER.map((act) => (
            <div key={act} className="card p-6">
              <p className="font-mono text-xs text-ink-3">ACT {actNumeral(act)}</p>
              <p className="mt-2 text-xl font-semibold tracking-tight text-ink">{ACTS[act].title}</p>
              <p className="mt-1 text-sm text-ink-3">{ACTS[act].summary}</p>
              <ol className="mt-6 space-y-1">
                {CHAPTERS.filter((c) => c.act === act).map((c) => (
                  <li key={c.slug}>
                    <Link
                      href={`/learn/${c.slug}`}
                      className="group -mx-2 flex items-baseline gap-3 rounded-xl px-2 py-2 transition hover:bg-surface-2"
                    >
                      <span className="font-mono text-xs text-ink-3">{String(c.number).padStart(2, "0")}</span>
                      <span className="min-w-0">
                        <span className="block font-medium text-ink-2 group-hover:text-ink">{c.title}</span>
                        <span className="block truncate text-xs text-ink-3">★ {c.lessons[c.lessons.length - 1].title.replace("Project: ", "")}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>

      {/* ── cta ── */}
      <section className="mx-auto max-w-6xl px-5 pt-28 sm:px-8">
        <div className="relative overflow-hidden rounded-[2rem] border border-line bg-surface px-6 py-16 text-center sm:px-12">
          <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
          <div className="relative">
            <h2 className="text-3xl font-semibold tracking-tight text-balance text-ink sm:text-5xl">
              Ten minutes is <span className="display text-signal italic">enough</span> to start.
            </h2>
            <p className="mx-auto mt-4 max-w-md text-lg text-ink-2">Lessons are short. Your progress is saved. Stop whenever.</p>
            <Link
              href="/learn"
              className="mt-8 inline-flex h-13 items-center gap-2 rounded-full bg-signal px-7 text-[15px] font-semibold text-signal-ink transition hover:brightness-110"
            >
              Start the journey <span aria-hidden>→</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
