"use client";

/**
 * Code the learner typed, on this device. Each exercise / notebook is one key:
 *   "<lesson id>:<hash of the starter code>"  a cell in a lesson
 *   "playground:notebook"                    the playground (JSON of its cells)
 *
 * Beside the code, a small meta record keeps when each key last changed here (resets too:
 * a key in `at` with no code is a reset), and whose account this device last synced with.
 * lib/code-sync.ts uses that to merge with the account, newest edit winning.
 */

const PREFIX = "learnrobotics:code:";
const META = "learnrobotics:code-meta:v1";

export type CodeItem = { key: string; code: string | null; at: number };
type Meta = { owner: string | null; at: Record<string, number> };

const ls = () => (typeof window === "undefined" ? null : window.localStorage);

function readMeta(): Meta {
  try {
    const m = JSON.parse(ls()?.getItem(META) ?? "null") as Meta | null;
    return { owner: m?.owner ?? null, at: m?.at ?? {} };
  } catch {
    return { owner: null, at: {} };
  }
}

function writeMeta(m: Meta) {
  try {
    ls()?.setItem(META, JSON.stringify(m));
  } catch {
    /* quota: sync just won't know the time */
  }
}

const localListeners = new Set<(key: string) => void>();
const remoteListeners = new Set<(items: CodeItem[]) => void>();

export function loadCode(key: string): string | null {
  try {
    return ls()?.getItem(PREFIX + key) ?? null;
  } catch {
    return null;
  }
}

/** Save (or with null, reset) one key. Counts as an edit made here, now. */
export function saveCode(key: string, code: string | null) {
  try {
    if (code === null) ls()?.removeItem(PREFIX + key);
    else ls()?.setItem(PREFIX + key, code);
  } catch {
    /* ignore */
  }
  const m = readMeta();
  m.at[key] = Date.now();
  writeMeta(m);
  localListeners.forEach((l) => l(key));
}

/** When this key last changed here; 1 for code saved before we kept times (oldest possible). */
export function codeTime(key: string) {
  return readMeta().at[key] ?? (loadCode(key) !== null ? 1 : 0);
}

/** Every key on this device, resets included. */
export function listLocalCode(): CodeItem[] {
  const store = ls();
  if (!store) return [];
  const meta = readMeta();
  const keys = new Set(Object.keys(meta.at));
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(PREFIX)) keys.add(k.slice(PREFIX.length));
  }
  return [...keys].map((key) => ({ key, code: loadCode(key), at: meta.at[key] ?? 1 }));
}

/** Take edits from the account. Open editors showing these keys update (see onRemoteCode). */
export function applyRemoteCode(items: CodeItem[]) {
  if (!items.length) return;
  const m = readMeta();
  for (const i of items) {
    try {
      if (i.code === null) ls()?.removeItem(PREFIX + i.key);
      else ls()?.setItem(PREFIX + i.key, i.code);
    } catch {
      /* ignore */
    }
    m.at[i.key] = i.at;
  }
  writeMeta(m);
  remoteListeners.forEach((l) => l(items));
}

/** Forget every saved code on this device (another account's, when someone else signs in here). */
export function clearLocalCode() {
  const store = ls();
  if (!store) return;
  const drop: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(PREFIX)) drop.push(k);
  }
  drop.forEach((k) => store.removeItem(k));
  const items = drop.map((k) => ({ key: k.slice(PREFIX.length), code: null, at: 0 }));
  writeMeta({ owner: null, at: {} });
  remoteListeners.forEach((l) => l(items));
}

export const codeOwner = () => readMeta().owner;
export function setCodeOwner(owner: string | null) {
  writeMeta({ ...readMeta(), owner });
}

/** Edits made on this device (to push). */
export function onLocalCodeChange(cb: (key: string) => void) {
  localListeners.add(cb);
  return () => void localListeners.delete(cb);
}

/** Edits that came from the account (to show in open editors). */
export function onRemoteCode(cb: (items: CodeItem[]) => void) {
  remoteListeners.add(cb);
  return () => void remoteListeners.delete(cb);
}
