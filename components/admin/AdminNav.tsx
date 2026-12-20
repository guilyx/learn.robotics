"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { useEffect, useRef, type ReactNode } from "react";

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

export const ADMIN_LINKS = [
  {
    href: "/admin",
    label: "Overview",
    icon: icon(
      <>
        <path d="M3 16.5h14" />
        <path d="M5.5 13.5v-4M10 13.5v-8M14.5 13.5v-6" />
      </>,
    ),
  },
  {
    href: "/admin/content",
    label: "Content",
    icon: icon(
      <>
        <path d="M3.5 4.5h13M5.5 8.5h9M7.5 12.5h5M9 16.5h2" />
      </>,
    ),
  },
  {
    href: "/admin/learners",
    label: "Learners",
    icon: icon(
      <>
        <circle cx="10" cy="7" r="3" />
        <path d="M4 16.5c.8-3 3.2-4.5 6-4.5s5.2 1.5 6 4.5" />
      </>,
    ),
  },
  {
    href: "/admin/email",
    label: "Email",
    icon: icon(
      <>
        <rect x="3" y="4.5" width="14" height="11" rx="2" />
        <path d="M3.5 6l6.5 5 6.5-5" />
      </>,
    ),
  },
  {
    href: "/admin/system",
    label: "System",
    icon: icon(
      <>
        <rect x="3.5" y="3.5" width="13" height="5" rx="1.5" />
        <rect x="3.5" y="11.5" width="13" height="5" rx="1.5" />
        <path d="M6.5 6h.01M6.5 14h.01" strokeWidth={2.2} />
      </>,
    ),
  },
];

const isActive = (path: string, href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));

/** Pages that live under Email. Shown as sub-items on the desktop rail and as a sub-nav on phones. */
export const EMAIL_LINKS = [
  { href: "/admin/email", label: "Log & templates" },
  { href: "/admin/email/campaigns", label: "Campaigns" },
  { href: "/admin/email/queue", label: "Queue" },
];

const isSubActive = (path: string, href: string) => (href === "/admin/email" ? path === href : path === href || path.startsWith(href + "/"));

/** Left rail on desktop. */
export function AdminSideNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="flex flex-col gap-0.5">
      {ADMIN_LINKS.map((l) => {
        const active = isActive(path, l.href);
        const email = l.href === "/admin/email";
        const exact = !email || path === l.href;
        return (
          <div key={l.href}>
            <Link
              href={l.href}
              aria-current={active && exact ? "page" : undefined}
              className={clsx(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
                active && exact ? "bg-surface-2 font-medium text-ink" : active ? "font-medium text-ink hover:bg-surface-2/60" : "text-ink-3 hover:bg-surface-2/60 hover:text-ink",
              )}
            >
              <span className={clsx(active ? "text-signal" : "text-ink-3")}>{l.icon}</span>
              {l.label}
            </Link>
            {email && (
              <div className="mt-0.5 mb-1 ml-5 flex flex-col gap-0.5 border-l border-line pl-2">
                {EMAIL_LINKS.slice(1).map((s) => {
                  const on = isSubActive(path, s.href);
                  return (
                    <Link
                      key={s.href}
                      href={s.href}
                      aria-current={on ? "page" : undefined}
                      className={clsx(
                        "rounded-lg px-3 py-1.5 text-[13px] transition",
                        on ? "bg-surface-2 font-medium text-ink" : "text-ink-3 hover:bg-surface-2/60 hover:text-ink",
                      )}
                    >
                      {s.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

/** Phones and tablets: Log · Campaigns · Queue, at the top of every email page. Hidden where the rail shows them. */
export function EmailSubNav() {
  const path = usePathname();
  return (
    <nav aria-label="Email" className="-mt-3 mb-6 lg:hidden">
      <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-line-strong p-1 [scrollbar-width:none]">
        {EMAIL_LINKS.map((s) => {
          const on = isSubActive(path, s.href);
          return (
            <Link
              key={s.href}
              href={s.href}
              aria-current={on ? "page" : undefined}
              className={clsx(
                "shrink-0 rounded-full px-3 py-1 text-[13px] font-medium whitespace-nowrap transition",
                on ? "bg-ink text-bg" : "text-ink-3 hover:text-ink",
              )}
            >
              {s.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Scrollable tabs on phones and tablets. */
export function AdminTabs() {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // Keep the current section visible when the row is wider than the screen.
  useEffect(() => {
    nav.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [path]);
  return (
    <nav ref={nav} aria-label="Admin" className="-mx-5 overflow-x-auto px-5 sm:-mx-8 sm:px-8 [scrollbar-width:none]">
      <div className="flex w-max gap-1">
        {ADMIN_LINKS.map((l) => {
          const active = isActive(path, l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] whitespace-nowrap transition",
                active ? "bg-ink font-medium text-bg" : "text-ink-3 hover:text-ink",
              )}
            >
              {l.icon}
              {l.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
