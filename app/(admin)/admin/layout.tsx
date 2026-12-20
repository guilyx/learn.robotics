import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/site/ThemeToggle";
import { AdminSideNav, AdminTabs } from "@/components/admin/AdminNav";
import { requireAdminPage } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin · learn.robotics" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAdminPage();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-line/60 bg-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-5 sm:px-8">
          <Link href="/" className="text-[15px]" aria-label="learn.robotics home">
            <Logo />
          </Link>
          <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold tracking-[0.12em] text-bg uppercase">Admin</span>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden max-w-56 truncate text-xs text-ink-3 md:block" title={user.email}>
              {user.email}
            </span>
            <ThemeToggle />
            <Link
              href="/learn"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-[13px] font-medium text-ink-2 transition hover:border-ink-3 hover:text-ink"
            >
              <span aria-hidden>←</span> Site
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-10 px-5 sm:px-8">
        <aside className="hidden w-48 shrink-0 lg:block">
          <div className="sticky top-14 pt-8">
            <AdminSideNav />
          </div>
        </aside>
        <div className="min-w-0 flex-1 pb-24">
          <div className="sticky top-14 z-30 -mx-5 border-b border-line/60 bg-bg/85 px-5 py-2 backdrop-blur-xl sm:-mx-8 sm:px-8 lg:hidden">
            <AdminTabs />
          </div>
          <main className="pt-8 lg:pt-10">{children}</main>
        </div>
      </div>
    </div>
  );
}
