"use client";

import { useState, type ReactNode } from "react";
import clsx from "clsx";
import { useGate } from "@/components/lesson/context";

/** Render `inline code` inside plain-string props. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("`") && p.endsWith("`") ? (
          <code key={i} className="rounded-md border border-line bg-surface-3 px-1.5 py-0.5 font-mono text-[0.86em] text-ink">
            {p.slice(1, -1)}
          </code>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/* ───────────── Quiz ───────────── */

export function Quiz({
  question,
  options,
  answer,
  explain,
  feedback,
}: {
  question: string;
  options: string[];
  /** index of the correct option */
  answer: number;
  explain?: string;
  /** optional per-option note shown when that option is picked */
  feedback?: (string | null)[];
}) {
  const gate = useGate("Answer the question to continue");
  const [picked, setPicked] = useState<number[]>([]);
  const [solved, setSolved] = useState(false);
  const last = picked[picked.length - 1];
  const gaveUp = !solved && picked.length >= 2;

  const choose = (i: number) => {
    if (solved || picked.includes(i)) return;
    setPicked((p) => [...p, i]);
    if (i === answer) {
      setSolved(true);
      gate.pass();
    } else if (picked.length + 1 >= 2) {
      gate.pass(); // don't trap anyone — reveal after two misses
    }
  };

  const done = solved || gaveUp;

  return (
    <div className="not-prose my-8 rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <p className="mb-1 text-[11px] font-semibold tracking-[0.18em] text-ink-3 uppercase">Quick check</p>
      <p className="mb-5 text-lg leading-snug font-medium text-ink text-balance">
        <Inline text={question} />
      </p>
      <div className="grid gap-2.5">
        {options.map((opt, i) => {
          const wasPicked = picked.includes(i);
          const isAnswer = i === answer;
          const showRight = isAnswer && done;
          const showWrong = wasPicked && !isAnswer;
          return (
            <button
              key={i}
              onClick={() => choose(i)}
              disabled={done || wasPicked}
              className={clsx(
                "group flex items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left text-[1rem] leading-snug transition",
                showRight && "border-good/50 bg-good/10 text-ink",
                showWrong && "animate-[shake_0.35s] border-bad/40 bg-bad/[0.07] text-ink-2",
                !showRight && !showWrong && !done && "border-line-strong text-ink-2 hover:border-ink-3 hover:bg-surface-2 hover:text-ink",
                !showRight && !showWrong && done && "border-line text-ink-3",
              )}
            >
              <span
                className={clsx(
                  "grid size-7 shrink-0 place-items-center rounded-full border font-mono text-xs",
                  showRight ? "border-good bg-good text-bg" : showWrong ? "border-bad/60 text-bad" : "border-line-strong text-ink-3",
                )}
              >
                {showRight ? "✓" : showWrong ? "✗" : String.fromCharCode(65 + i)}
              </span>
              <span>
                <Inline text={opt} />
              </span>
            </button>
          );
        })}
      </div>

      {last !== undefined && last !== answer && !done && (
        <p className="mt-4 animate-fade-up text-[0.98rem] text-ink-2">
          {feedback?.[last] ?? "Not quite. Have another go."}
        </p>
      )}
      {done && (
        <div className="mt-5 animate-fade-up rounded-xl bg-surface-2 px-4 py-3.5 text-[0.98rem] leading-relaxed text-ink-2">
          <p className={clsx("mb-1 font-semibold", solved ? "text-good" : "text-grad")}>
            {solved ? (picked.length === 1 ? "Exactly right." : "Got there.") : `The answer is ${String.fromCharCode(65 + answer)}.`}
          </p>
          {explain && <Inline text={explain} />}
        </div>
      )}
    </div>
  );
}

/* ───────────── Predict: commit to a guess before seeing the answer ───────────── */

export function Predict({
  question,
  min,
  max,
  step = 1,
  answer,
  unit = "",
  explain,
  tolerance,
  children,
}: {
  question: string;
  min: number;
  max: number;
  step?: number;
  answer: number;
  unit?: string;
  explain?: string;
  /** how close counts as "close" (defaults to 10% of the range) */
  tolerance?: number;
  children?: ReactNode;
}) {
  const gate = useGate("Lock in a guess to continue");
  const [guess, setGuess] = useState((min + max) / 2);
  const [locked, setLocked] = useState(false);
  const tol = tolerance ?? (max - min) * 0.1;
  const close = Math.abs(guess - answer) <= tol;
  const fmt = (v: number) => `${Number(v.toFixed(step < 1 ? String(step).split(".")[1]?.length ?? 2 : 0))}${unit}`;
  const pct = (v: number) => ((v - min) / (max - min)) * 100;

  return (
    <div className="not-prose my-8 rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <p className="mb-1 text-[11px] font-semibold tracking-[0.18em] text-ink-3 uppercase">Predict first</p>
      <p className="mb-6 text-lg leading-snug font-medium text-ink text-balance">
        <Inline text={question} />
      </p>

      <div className="relative px-1">
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-mono text-3xl font-semibold tracking-tight text-ink tabular-nums">{fmt(guess)}</span>
          <span className="text-xs text-ink-3">your guess</span>
        </div>
        <input
          type="range"
          className="slider"
          min={min}
          max={max}
          step={step}
          value={guess}
          disabled={locked}
          onChange={(e) => setGuess(Number(e.target.value))}
          style={{ ["--fill" as string]: `${pct(guess)}%` }}
          aria-label="Your guess"
        />
        <div className="flex justify-between font-mono text-xs text-ink-3">
          <span>{fmt(min)}</span>
          <span>{fmt(max)}</span>
        </div>
        {locked && (
          <div
            className="pointer-events-none absolute top-[52px] h-7 w-0.5 -translate-x-1/2 animate-fade-up rounded bg-good"
            style={{ left: `calc(${pct(answer)}% )` }}
          >
            <span className="absolute -top-6 left-1/2 -translate-x-1/2 rounded-md bg-good px-1.5 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-bg">
              {fmt(answer)}
            </span>
          </div>
        )}
      </div>

      {!locked ? (
        <button
          onClick={() => {
            setLocked(true);
            gate.pass();
          }}
          className="mt-6 h-10 rounded-full bg-ink px-5 text-sm font-semibold text-bg transition hover:bg-signal"
        >
          Lock it in
        </button>
      ) : (
        <div className="mt-8 animate-fade-up rounded-xl bg-surface-2 px-4 py-3.5 text-[0.98rem] leading-relaxed text-ink-2">
          <p className={clsx("mb-1 font-semibold", close ? "text-good" : "text-grad")}>
            {close ? "Close! " : "Interesting guess. "}
            The answer is {fmt(answer)}.
          </p>
          {explain && <Inline text={explain} />}
          {children}
        </div>
      )}
    </div>
  );
}
