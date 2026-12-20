"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { signOut, useSession } from "@/lib/session-client";

/** Header control: "Sign in" when signed out, an initial + menu when signed in. */
export function AccountMenu() {
  const { status, user } = useSession();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (status === "loading") return <span className="size-9" aria-hidden />;
  if (!user)
    return (
      <Link
        href="/signin"
        className="flex h-9 items-center rounded-full bg-ink px-3.5 text-sm font-semibold whitespace-nowrap text-bg transition hover:bg-signal hover:text-signal-ink sm:px-4"
      >
        Sign in
      </Link>
    );

  const initial = (user.name ?? user.email).trim()[0]?.toUpperCase() ?? "?";
  return (
    <div ref={root} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Your account"
        className="grid size-9 place-items-center rounded-full bg-signal text-sm font-semibold text-signal-ink transition hover:brightness-110"
      >
        {initial}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-64 origin-top-right animate-fade-up rounded-2xl border border-line-strong bg-surface-2 p-1.5 shadow-xl shadow-black/10"
        >
          <p className="truncate px-3 pt-2 pb-2 text-xs text-ink-3">{user.email}</p>
          {[
            { href: "/learn", label: "Your journey" },
            { href: "/plan", label: "Study plan & reminders" },
            { href: "/account", label: "Account & passkeys" },
            ...(user.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
          ].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-sm text-ink transition hover:bg-surface-3"
            >
              {l.label}
            </Link>
          ))}
          <button
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              await signOut();
              router.refresh();
            }}
            className={clsx("block w-full rounded-xl px-3 py-2.5 text-left text-sm text-ink-2 transition hover:bg-surface-3")}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
