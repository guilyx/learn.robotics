"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

const LINKS = [
  { href: "/learn", label: "Journey", mobile: true },
  { href: "/plan", label: "Plan", mobile: false },
  { href: "/playground", label: "Playground", mobile: false },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <nav className="flex items-center gap-1 text-sm">
      {LINKS.map((l) => {
        const active = path === l.href || path.startsWith(l.href + "/");
        return (
          <Link
            key={l.href}
            href={l.href}
            className={clsx(
              "rounded-full px-2.5 py-1.5 transition sm:px-3",
              !l.mobile && "hidden sm:inline",
              active ? "bg-surface-2 text-ink" : "text-ink-3 hover:text-ink",
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
