"use client";

/**
 * Theme preference: "system" (follow the OS), "light" ("Whiteprint") or "dark" ("Blueprint").
 * The resolved theme is a `dark` class on <html>, set before first paint by THEME_SCRIPT
 * so there's no flash, then kept in sync here.
 */

import { useSyncExternalStore } from "react";

export type ThemePref = "system" | "light" | "dark";
import { THEME_KEY } from "./theme-script";
export { THEME_KEY };

const listeners = new Set<() => void>();
let mq: MediaQueryList | null = null;

function read(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function apply(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!mq) {
    mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", () => {
      if (read() === "system") apply("system");
      listeners.forEach((l) => l());
    });
    window.addEventListener("storage", (e) => {
      if (e.key !== THEME_KEY) return;
      apply(read());
      listeners.forEach((l) => l());
    });
  }
  return () => listeners.delete(cb);
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    /* private mode: still apply for this page */
  }
  apply(pref);
  listeners.forEach((l) => l());
}

export function useThemePref(): ThemePref {
  return useSyncExternalStore(subscribe, read, () => "system");
}
