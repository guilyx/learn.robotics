import type { Metadata } from "next";
import { requireUserPage } from "@/lib/auth/session";
import { listNotifications, unreadCount } from "@/lib/notifications";
import { NotificationsList } from "@/components/notifications/NotificationsList";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const { user } = await requireUserPage("/notifications");
  const [page, unread] = await Promise.all([listNotifications(user.id, { limit: 20 }), unreadCount(user.id)]);
  return (
    <div className="mx-auto max-w-2xl px-5 pt-12 sm:px-8 sm:pt-16">
      <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">Notifications</p>
      <h1 className="mt-3 mb-2 text-4xl font-semibold tracking-tight text-ink">
        What&apos;s <span className="display text-signal italic">new</span>
      </h1>
      <p className="mb-8 text-[15px] text-ink-3">Reminders, your week, finished chapters and news. Reminders disappear at the end of their day.</p>
      <NotificationsList initial={page.items} nextBefore={page.nextBefore} unread={unread} />
    </div>
  );
}
