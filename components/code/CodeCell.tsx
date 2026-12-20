"use client";

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { usePython, useWarmPython, type RunResult } from "./python";
import { hash, useHydrated } from "@/lib/progress";
import { loadCode, onRemoteCode, saveCode } from "@/lib/code-store";
import { useGate, useIsActiveStep } from "@/components/lesson/context";

const Editor = lazy(() => import("./CodeMirrorEditor"));

/* ───────────── shared pieces ───────────── */

function useSavedCode(initial: string, namespace: string) {
  const key = `${namespace}:${hash(initial)}`;
  const hydrated = useHydrated();
  const [code, setCode] = useState(initial);
  const loaded = useRef(false);
  useEffect(() => {
    if (!hydrated || loaded.current) return;
    loaded.current = true;
    const saved = loadCode(key);
    if (saved !== null && saved !== initial) setCode(saved);
  }, [hydrated, key, initial]);
  // Edited (or reset) on another device: show it here too.
  useEffect(
    () =>
      onRemoteCode((items) => {
        const hit = items.find((i) => i.key === key);
        if (hit) setCode(hit.code ?? initial);
      }),
    [key, initial],
  );
  const update = (v: string) => {
    setCode(v);
    saveCode(key, v === initial ? null : v);
  };
  return [code, update] as const;
}

function StaticCode({ code }: { code: string }) {
  return (
    <pre className="m-0! overflow-x-auto rounded-none! border-0! bg-transparent! py-3.5! pr-4! pl-12! font-mono text-[0.9rem] leading-[1.65] text-ink-2">
      {code}
    </pre>
  );
}

export function CodeEditor({
  code,
  onChange,
  onRun,
}: {
  code: string;
  onChange: (v: string) => void;
  onRun: () => void;
}) {
  const hydrated = useHydrated();
  if (!hydrated) return <StaticCode code={code} />;
  return (
    <Suspense fallback={<StaticCode code={code} />}>
      <Editor value={code} onChange={onChange} onRun={onRun} />
    </Suspense>
  );
}

export function StatusDot({ status }: { status: string }) {
  return (
    <span
      className={clsx(
        "size-2 rounded-full",
        status === "ready" && "bg-good",
        status === "running" && "animate-pulse bg-signal",
        status === "loading" && "animate-pulse bg-grad",
        status === "cold" && "bg-ink-3",
        status === "error" && "bg-bad",
      )}
    />
  );
}

export function Output({ result, live }: { result: RunResult | null; live: string | null }) {
  const text = live ?? result?.stdout ?? "";
  if (!result && !live) return null;
  const empty = result && !text && !result.result && !result.figures.length && !result.error;
  return (
    <div className="border-t border-line bg-bg/60 px-4 py-3 font-mono text-[0.85rem] leading-relaxed">
      {text && <pre className="m-0! border-0! bg-transparent! p-0! whitespace-pre-wrap text-ink-2">{text}</pre>}
      {result?.result && (
        <pre className="m-0! mt-1! border-0! bg-transparent! p-0! whitespace-pre-wrap text-ink">
          <span className="text-signal select-none">→ </span>
          {result.result}
        </pre>
      )}
      {result?.figures.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={src} alt="Plot output" className="mt-3 w-full rounded-lg" />
      ))}
      {result?.error && (
        <pre className="m-0! mt-1! border-0! bg-transparent! p-0! whitespace-pre-wrap text-bad">{result.error}</pre>
      )}
      {empty && <p className="text-ink-3 italic">Ran without output.</p>}
    </div>
  );
}

export function CodeShell({
  title,
  status,
  note,
  actions,
  children,
  footer,
}: {
  title?: string;
  status: string;
  note: string;
  actions: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const label =
    status === "loading"
      ? note || "Starting Python…"
      : status === "running"
        ? "Running…"
        : status === "error"
          ? note
          : status === "ready"
            ? "Python ready"
            : "Python";
  return (
    <div className="not-prose my-6 overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <StatusDot status={status} />
        <span className="min-w-0 flex-1 truncate text-sm">
          {title ? <span className="font-medium text-ink">{title}</span> : null}
          <span className={clsx("text-ink-3", title && "ml-2 hidden sm:inline")}>{label}</span>
        </span>
        <div className="flex items-center gap-1.5">{actions}</div>
      </div>
      {children}
      {footer}
    </div>
  );
}

export function IconButton({
  onClick,
  title,
  children,
  disabled,
}: {
  onClick: () => void;
  title: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      disabled={disabled}
      className="grid size-8 place-items-center rounded-full text-ink-3 transition hover:bg-surface-3 hover:text-ink disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export const ResetIcon = () => (
  <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={1.7}>
    <path d="M2.5 8a5.5 5.5 0 1 0 1.7-4" strokeLinecap="round" />
    <path d="M2.5 2.5v3h3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function RunButton({ onClick, running, label = "Run" }: { onClick: () => void; running: boolean; label?: string }) {
  return (
    <button
      onClick={onClick}
      disabled={running}
      className="flex h-8 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[13px] font-semibold text-bg transition hover:bg-signal disabled:opacity-60"
      title="Run (Shift+Enter)"
    >
      <svg viewBox="0 0 12 12" className="size-2.5" fill="currentColor">
        <path d="M2.5 1.5v9l8-4.5z" />
      </svg>
      {running ? "Running" : label}
    </button>
  );
}

/* ───────────── CodeCell: runnable example ───────────── */

export function CodeCell({ code: initial, title, autorun }: { code: string; title?: string; autorun?: string | boolean }) {
  const py = usePython();
  useWarmPython();
  const [code, setCode] = useSavedCode(initial, py.namespace);
  const [result, setResult] = useState<RunResult | null>(null);
  const [live, setLive] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const active = useIsActiveStep();
  const didAuto = useRef(false);

  const run = async () => {
    if (running) return;
    setRunning(true);
    setLive(null);
    const r = await py.run(code, (t) => setLive(t));
    setLive(null);
    setResult(r);
    setRunning(false);
  };

  useEffect(() => {
    if (autorun && active && !didAuto.current) {
      didAuto.current = true;
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autorun, active]);

  return (
    <CodeShell
      title={title}
      status={running ? "running" : py.status}
      note={py.note}
      actions={
        <>
          {code !== initial && (
            <IconButton onClick={() => setCode(initial)} title="Reset code">
              <ResetIcon />
            </IconButton>
          )}
          <RunButton onClick={run} running={running} />
        </>
      }
      footer={<Output result={result} live={live} />}
    >
      <CodeEditor code={code} onChange={setCode} onRun={run} />
    </CodeShell>
  );
}

/* ───────────── CodeChallenge: exercise with tests ───────────── */

function assertionMessage(error: string) {
  const last = error.trim().split("\n").pop() ?? error;
  const m = last.match(/^AssertionError:?\s*(.*)$/);
  if (m) return m[1] || "A test failed.";
  return null;
}

export function CodeChallenge({
  code: initial,
  tests = "",
  solution,
  title,
  hint,
}: {
  code: string;
  tests?: string;
  solution?: string;
  title?: string;
  hint?: string;
}) {
  const py = usePython();
  useWarmPython();
  const gate = useGate("Pass the tests (or peek at the solution) to continue");
  const [code, setCode] = useSavedCode(initial, py.namespace);
  const [result, setResult] = useState<RunResult | null>(null);
  const [live, setLive] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [verdict, setVerdict] = useState<{ ok: boolean; msg: string } | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

  const check = async () => {
    if (running) return;
    setRunning(true);
    setVerdict(null);
    setLive(null);
    const r = await py.run(code, (t) => setLive(t));
    setLive(null);
    setResult(r);
    if (r.error) {
      setVerdict({ ok: false, msg: "Your code raised an error before the tests could run. Read the message below." });
      setAttempts((a) => a + 1);
      setRunning(false);
      return;
    }
    if (tests.trim()) {
      const t = await py.run(tests);
      if (t.error) {
        setVerdict({ ok: false, msg: assertionMessage(t.error) ?? t.error });
        setAttempts((a) => a + 1);
      } else {
        setVerdict({ ok: true, msg: "All tests passed." });
        gate.pass();
      }
    } else {
      setVerdict({ ok: true, msg: "Ran successfully." });
      gate.pass();
    }
    setRunning(false);
  };

  return (
    <CodeShell
      title={title ?? "Your turn"}
      status={running ? "running" : py.status}
      note={py.note}
      actions={
        <>
          {code !== initial && (
            <IconButton onClick={() => setCode(initial)} title="Reset code">
              <ResetIcon />
            </IconButton>
          )}
          <RunButton onClick={check} running={running} label={tests ? "Check" : "Run"} />
        </>
      }
      footer={
        <>
          <Output result={result} live={live} />
          {verdict && (
            <div
              className={clsx(
                "flex items-start gap-2.5 border-t px-4 py-3 text-sm animate-fade-up",
                verdict.ok ? "border-good/30 bg-good/10 text-good" : "border-bad/30 bg-bad/[0.07] text-bad",
              )}
              role="status"
            >
              <span className="mt-px font-bold">{verdict.ok ? "✓" : "✗"}</span>
              <span>{verdict.msg}</span>
            </div>
          )}
          {(hint || solution) && (
            <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5 text-sm">
              {hint && (
                <button onClick={() => setShowHint((s) => !s)} className="rounded-full px-2.5 py-1 text-ink-3 hover:bg-surface-3 hover:text-ink">
                  {showHint ? "Hide hint" : "Hint"}
                </button>
              )}
              {solution && (attempts >= 2 || showSolution) && (
                <button
                  onClick={() => {
                    setShowSolution((s) => !s);
                    gate.pass();
                  }}
                  className="rounded-full px-2.5 py-1 text-ink-3 hover:bg-surface-3 hover:text-ink"
                >
                  {showSolution ? "Hide solution" : "Show solution"}
                </button>
              )}
              {solution && attempts < 2 && !showSolution && (
                <span className="text-xs text-ink-3">Solution unlocks after two tries.</span>
              )}
            </div>
          )}
          {showHint && hint && <p className="border-t border-line px-4 py-3 text-sm text-ink-2">💡 {hint}</p>}
          {showSolution && solution && (
            <div className="border-t border-line">
              <div className="flex items-center justify-between px-4 pt-3 text-xs tracking-wide text-ink-3 uppercase">
                Solution
                <button
                  onClick={() => setCode(solution)}
                  className="rounded-full px-2.5 py-1 normal-case tracking-normal hover:bg-surface-3 hover:text-ink"
                >
                  Copy into editor
                </button>
              </div>
              <pre className="m-0! border-0! bg-transparent! px-4! pt-2! pb-4! font-mono text-[0.85rem] whitespace-pre-wrap text-ink-2">
                {solution}
              </pre>
            </div>
          )}
        </>
      }
    >
      <CodeEditor code={code} onChange={setCode} onRun={check} />
    </CodeShell>
  );
}
