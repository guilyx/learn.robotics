"use client";

/**
 * Main-thread side of the in-browser Python runtime.
 *
 * One shared Web Worker runs Pyodide. Each lesson gets its own namespace, so
 * cells in a lesson share variables (like a notebook) but lessons don't leak
 * into each other. A run that takes too long kills and restarts the worker.
 */

import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { currentTheme } from "@/lib/palette";

export type PyStatus = "cold" | "loading" | "ready" | "running" | "error";

export interface RunResult {
  stdout: string;
  result: string | null;
  figures: string[];
  error: string | null;
  ms: number;
}

type Pending = {
  resolve: (r: RunResult) => void;
  onOutput?: (text: string) => void;
  out: string[];
  started: number;
  timer?: ReturnType<typeof setTimeout>;
  /** Infinite-loop guard, armed once the code itself starts (not while packages download). */
  timeout?: number;
};

const TIMEOUT_MS = 20_000;

class PyRuntime {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private queue: Promise<unknown> = Promise.resolve();
  status: PyStatus = "cold";
  note = "";
  private listeners = new Set<() => void>();

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  private set(status: PyStatus, note = "") {
    this.status = status;
    this.note = note;
    this.snapshot = { status, note };
    this.listeners.forEach((l) => l());
  }
  snapshot: { status: PyStatus; note: string } = { status: "cold", note: "" };

  private ensureWorker() {
    if (this.worker) return this.worker;
    const w = new Worker("/py-worker.js", { type: "module" });
    w.onmessage = (e: MessageEvent) => this.onMessage(e.data);
    w.onerror = () => this.set("error", "Python failed to load. Check your connection and retry.");
    this.worker = w;
    return w;
  }

  private onMessage(msg: { id: number; type: string; text?: string; result?: string | null; figures?: string[]; error?: string }) {
    const p = this.pending.get(msg.id);
    if (msg.type === "status") {
      this.set(this.status === "running" ? "running" : "loading", msg.text ?? "");
      return;
    }
    if (!p) return;
    if (msg.type === "started") {
      if (p.timeout && !p.timer) this.arm(msg.id, p);
      return;
    }
    if (msg.type === "stdout" || msg.type === "stderr") {
      p.out.push(msg.text ?? "");
      p.onOutput?.(p.out.join("\n"));
      return;
    }
    if (msg.type === "done" || msg.type === "error") {
      clearTimeout(p.timer);
      this.pending.delete(msg.id);
      this.set("ready");
      p.resolve({
        stdout: p.out.join("\n"),
        result: msg.result ?? null,
        figures: msg.figures ?? [],
        error: msg.type === "error" ? (msg.error ?? "Error") : null,
        ms: performance.now() - p.started,
      });
    }
  }

  /** Start the infinite-loop guard for a pending job. */
  private arm(id: number, p: Pending) {
    const timeout = p.timeout ?? TIMEOUT_MS;
    p.timer = setTimeout(() => {
      if (!this.pending.has(id)) return;
      this.restart();
      p.resolve({
        stdout: p.out.join("\n"),
        result: null,
        figures: [],
        error: `Stopped after ${timeout / 1000}s. Infinite loop? Python was restarted, so re-run earlier cells.`,
        ms: timeout,
      });
    }, timeout);
  }

  /**
   * Send a job to the worker. With `deferTimeout`, the timeout only starts when the worker says the
   * code itself has started, so a slow first download of numpy/matplotlib isn't mistaken for a loop.
   */
  private send(payload: Record<string, unknown>, onOutput?: (t: string) => void, timeout = TIMEOUT_MS, deferTimeout = false) {
    const id = ++this.seq;
    const w = this.ensureWorker();
    return new Promise<RunResult>((resolve) => {
      const p: Pending = { resolve, onOutput, out: [], started: performance.now(), timeout: timeout > 0 ? timeout : undefined };
      this.pending.set(id, p);
      if (timeout > 0 && !deferTimeout) this.arm(id, p);
      w.postMessage({ id, ...payload });
    });
  }

  /** Start downloading Python in the background. Safe to call many times. */
  warm() {
    if (this.status !== "cold") return;
    this.set("loading", "Starting Python…");
    this.queue = this.queue.then(() => this.send({ type: "init" }, undefined, 0));
  }

  run(namespace: string, setup: string, code: string, onOutput?: (t: string) => void) {
    if (this.status === "cold") this.set("loading", "Starting Python…");
    const job = this.queue.then(() => {
      this.set("running");
      return this.send({ type: "run", namespace, setup, code, theme: currentTheme() }, onOutput, TIMEOUT_MS, true);
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  reset(namespace: string) {
    this.queue = this.queue.then(() => this.send({ type: "reset", namespace }));
    return this.queue;
  }

  /** Kill a stuck worker. Namespaces are lost. */
  restart() {
    this.worker?.terminate();
    this.worker = null;
    this.pending.forEach((p) => clearTimeout(p.timer));
    this.pending.clear();
    this.queue = Promise.resolve();
    this.set("cold");
  }
}

let runtime: PyRuntime | null = null;
function getRuntime() {
  if (!runtime) runtime = new PyRuntime();
  return runtime;
}

const SERVER = { status: "cold" as PyStatus, note: "" };

export function usePyStatus() {
  const rt = typeof window === "undefined" ? null : getRuntime();
  return useSyncExternalStore(
    rt ? rt.subscribe : () => () => {},
    () => (rt ? rt.snapshot : SERVER),
    () => SERVER,
  );
}

/* ── per-lesson context ── */

const PyContext = createContext<{ namespace: string; setup: string }>({ namespace: "global", setup: "" });

export function PythonProvider({
  namespace,
  setup = "",
  children,
}: {
  namespace: string;
  setup?: string;
  children: ReactNode;
}) {
  return <PyContext.Provider value={{ namespace, setup }}>{children}</PyContext.Provider>;
}

export function usePython() {
  const { namespace, setup } = useContext(PyContext);
  const status = usePyStatus();
  return {
    ...status,
    namespace,
    run: (code: string, onOutput?: (t: string) => void) => getRuntime().run(namespace, setup, code, onOutput),
    reset: () => getRuntime().reset(namespace),
    stop: () => getRuntime().restart(),
    warm: () => getRuntime().warm(),
  };
}

/** Pre-load Python when a component that needs it mounts (after the page is idle). */
export function useWarmPython() {
  useEffect(() => {
    const rt = getRuntime();
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (ric) ric(() => rt.warm());
    else setTimeout(() => rt.warm(), 800);
  }, []);
}
