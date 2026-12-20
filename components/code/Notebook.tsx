"use client";

import { useEffect, useRef, useState } from "react";
import { PythonProvider, usePython, useWarmPython, type RunResult } from "./python";
import { CodeEditor, CodeShell, IconButton, Output, RunButton } from "./CodeCell";
import { useHydrated } from "@/lib/progress";
import { loadCode, onRemoteCode, saveCode } from "@/lib/code-store";
import { useCodeSyncStatus } from "@/lib/code-sync";

/**
 * A small in-browser notebook. Cells share one namespace, like Jupyter.
 * Saved on this device, and to the account when signed in (it follows you across devices).
 */

type Cell = { id: string; code: string };

const STARTER: Cell[] = [
  {
    id: "c1",
    code: `# This is real Python, running in your browser.\n# Shift+Enter runs a cell. Variables carry over between cells.\nimport numpy as np\n\n# A robot's pose: x and y in metres, heading in radians\npose = np.array([1.0, 2.0, np.radians(30)])\npose`,
  },
  {
    id: "c2",
    code: `# One time step of the unicycle model (chapter 1)\nv, omega, dt = 0.5, 0.4, 0.1\nx, y, theta = pose\nx += v * np.cos(theta) * dt\ny += v * np.sin(theta) * dt\ntheta += omega * dt\nprint(f"x = {x:.3f} m, y = {y:.3f} m, heading = {np.degrees(theta):.1f}°")`,
  },
  {
    id: "c3",
    code: `import matplotlib.pyplot as plt\n\n# Drive for 12 seconds and plot the path\nxs, ys = [x], [y]\nfor _ in range(120):\n    x += v * np.cos(theta) * dt\n    y += v * np.sin(theta) * dt\n    theta += omega * dt\n    xs.append(x)\n    ys.append(y)\nplt.plot(xs, ys)\nplt.axis("equal")\nplt.title("A robot driving an arc")\nplt.show()`,
  },
];

/** Key in the code store (synced). The notebook used to live under OLD_KEY on its own. */
const KEY = "playground:notebook";
const OLD_KEY = "learnrobotics:notebook:v1";
const parse = (s: string | null): Cell[] | null => {
  try {
    const v = s ? (JSON.parse(s) as Cell[]) : null;
    return Array.isArray(v) ? v.filter((c) => typeof c?.id === "string" && typeof c?.code === "string") : null;
  } catch {
    return null;
  }
};
let uid = 100;

function NotebookCell({
  cell,
  index,
  onChange,
  onDelete,
  registerRun,
}: {
  cell: Cell;
  index: number;
  onChange: (code: string) => void;
  onDelete: () => void;
  registerRun: (fn: () => Promise<RunResult>) => void;
}) {
  const py = usePython();
  const [result, setResult] = useState<RunResult | null>(null);
  const [live, setLive] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const code = useRef(cell.code);
  code.current = cell.code;

  const run = async () => {
    setRunning(true);
    setLive(null);
    const r = await py.run(code.current, (t) => setLive(t));
    setLive(null);
    setResult(r);
    setRunning(false);
    return r;
  };
  registerRun(run);

  return (
    <div className="relative">
      <span className="absolute top-3 -left-12 hidden font-mono text-xs text-ink-3 lg:block">[{index + 1}]</span>
      <CodeShell
        status={running ? "running" : py.status}
        note={py.note}
        actions={
          <>
            <IconButton onClick={onDelete} title="Delete cell">
              <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={1.6}>
                <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </IconButton>
            <RunButton onClick={run} running={running} />
          </>
        }
        footer={<Output result={result} live={live} />}
      >
        <CodeEditor code={cell.code} onChange={onChange} onRun={run} />
      </CodeShell>
    </div>
  );
}

function NotebookInner() {
  useWarmPython();
  const py = usePython();
  const hydrated = useHydrated();
  const [cells, setCells] = useState<Cell[]>(STARTER);
  const runners = useRef(new Map<string, () => Promise<RunResult>>());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!hydrated) return;
    let saved = parse(loadCode(KEY));
    if (!saved) {
      // One-time move from the old, device-only key.
      saved = parse(localStorage.getItem(OLD_KEY));
      if (saved) saveCode(KEY, JSON.stringify(saved));
      localStorage.removeItem(OLD_KEY);
    }
    if (saved) setCells(saved);
  }, [hydrated]);

  // Changed on another device: take it.
  useEffect(
    () =>
      onRemoteCode((items) => {
        const hit = items.find((i) => i.key === KEY);
        if (hit) setCells(parse(hit.code) ?? STARTER);
      }),
    [],
  );

  const save = (next: Cell[]) => {
    setCells(next);
    const same = JSON.stringify(next) === JSON.stringify(STARTER);
    saveCode(KEY, same ? null : JSON.stringify(next));
  };

  const runAll = async () => {
    setBusy(true);
    for (const c of cells) {
      const r = await runners.current.get(c.id)?.();
      if (r?.error) break;
    }
    setBusy(false);
  };

  return (
    <div>
      <div className="sticky top-16 z-30 -mx-2 mb-6 flex flex-wrap items-center gap-2 bg-bg/85 px-2 py-3 backdrop-blur">
        <button
          onClick={runAll}
          disabled={busy}
          className="flex h-9 items-center gap-2 rounded-full bg-signal px-4 text-[13px] font-semibold text-signal-ink transition hover:brightness-110 disabled:opacity-60"
        >
          ▶ Run all
        </button>
        <button
          onClick={() => py.reset()}
          className="h-9 rounded-full border border-line-strong px-4 text-[13px] font-medium text-ink-2 transition hover:border-ink-3 hover:text-ink"
          title="Forget all variables"
        >
          Restart Python
        </button>
        <button
          onClick={() => save(STARTER)}
          className="h-9 rounded-full px-3 text-[13px] text-ink-3 transition hover:text-ink"
        >
          Reset notebook
        </button>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-ink-3">
          <SyncNote />
          <span>
            numpy &amp; matplotlib available · <span className="kbd">Shift</span> + <span className="kbd">Enter</span> to run
          </span>
        </span>
      </div>

      <div className="space-y-2">
        {cells.map((c, i) => (
          <div key={c.id}>
            <NotebookCell
              cell={c}
              index={i}
              onChange={(code) => save(cells.map((x) => (x.id === c.id ? { ...x, code } : x)))}
              onDelete={() => save(cells.filter((x) => x.id !== c.id))}
              registerRun={(fn) => runners.current.set(c.id, fn)}
            />
          </div>
        ))}
      </div>

      <button
        onClick={() => save([...cells, { id: `c${Date.now()}${uid++}`, code: "" }])}
        className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong text-sm text-ink-3 transition hover:border-ink-3 hover:text-ink"
      >
        + Add cell
      </button>
    </div>
  );
}

/** Where your code is: on this device only, or on your account too. */
function SyncNote() {
  const s = useCodeSyncStatus();
  const hydrated = useHydrated();
  if (!hydrated) return null;
  const [dot, text] =
    s === "off"
      ? ["bg-line-strong", "Saved on this device"]
      : s === "syncing"
        ? ["bg-grad animate-pulse", "Saving to your account…"]
        : s === "saved"
          ? ["bg-good", "Saved to your account"]
          : ["bg-bad", "Offline: saved here, syncs when you're back"];
  return (
    <span className="inline-flex items-center gap-1.5" role="status" aria-live="polite">
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden />
      {text}
    </span>
  );
}

export function Notebook() {
  return (
    <PythonProvider namespace="playground">
      <NotebookInner />
    </PythonProvider>
  );
}
