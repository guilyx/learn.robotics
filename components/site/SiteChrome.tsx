import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { LevelSwitcher } from "./LevelSwitcher";
import { NavLinks } from "./NavLinks";
import { ThemeToggle } from "./ThemeToggle";
import { AccountMenu } from "./AccountMenu";
import { NotificationBell } from "@/components/notifications/Bell";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/60 bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-8">
        <Link href="/" className="shrink-0 text-[17px]" aria-label="learn.robotics home">
          <Logo />
        </Link>
        <NavLinks />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <span className="hidden sm:block">
            <LevelSwitcher />
          </span>
          <NotificationBell />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-32 border-t border-line/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-sm text-ink-3 sm:flex-row sm:items-center sm:px-8">
        <Logo className="text-ink-2" />
        <p className="sm:ml-4">See it. Play with it. Build it.</p>
        <nav className="flex gap-5 sm:ml-auto">
          <Link href="/learn" className="hover:text-ink">
            Journey
          </Link>
          <Link href="/playground" className="hover:text-ink">
            Playground
          </Link>
        </nav>
      </div>
    </footer>
  );
}
