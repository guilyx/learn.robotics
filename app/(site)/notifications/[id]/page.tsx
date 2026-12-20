import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUserPage } from "@/lib/auth/session";
import { getNotification, toItem } from "@/lib/notifications";
import { NOTIFICATION_KINDS } from "@/lib/notifications/meta";
import { KindIcon } from "@/components/notifications/parts";
import { MessageBody } from "@/components/notifications/MessageBody";
import { MarkRead } from "@/components/notifications/NotificationsList";
import { requestOrigin } from "@/lib/auth/request";
import { emailOrigin } from "@/lib/email/origin";

export const metadata: Metadata = { title: "Message", robots: { index: false } };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/** The full message behind a notification (campaigns), personalised when it was sent. */
export default async function NotificationPage({ params }: Props) {
  const { id } = await params;
  const { user } = await requireUserPage(`/notifications/${id}`);
  const row = await getNotification(user.id, id);
  if (!row) notFound();
  const n = toItem(row);
  const own = n.href === `/notifications/${n.id}`;
  return (
    <div className="mx-auto max-w-2xl px-5 pt-12 sm:px-8 sm:pt-16">
      <MarkRead id={n.id} unread={!n.readAt} />
      <Link href="/notifications" className="text-sm text-ink-3 hover:text-ink">
        ← All notifications
      </Link>
      <article className="card mt-6 p-6 sm:p-9">
        <div className="flex items-center gap-3">
          <KindIcon kind={n.kind} size={36} />
          <p className="text-sm text-ink-3">
            {NOTIFICATION_KINDS[n.kind]?.label ?? "Notice"} ·{" "}
            <time dateTime={n.createdAt}>{new Date(n.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</time>
          </p>
        </div>
        <h1 className="mt-5 text-3xl leading-tight font-semibold tracking-tight text-ink">{n.title}</h1>
        {n.body && <p className="mt-2 text-[17px] text-ink-3">{n.body}</p>}
        <div className="mt-7 border-t border-line pt-7">
          {row.content ? <MessageBody src={row.content} sites={[await emailOrigin(), await requestOrigin()]} /> : <p className="text-ink-2">{n.body}</p>}
        </div>
        {n.href && !own && (
          <Link
            href={n.href}
            className="mt-8 inline-flex h-11 items-center rounded-full bg-signal px-5 text-sm font-semibold text-signal-ink transition hover:brightness-110"
          >
            Open →
          </Link>
        )}
      </article>
    </div>
  );
}
