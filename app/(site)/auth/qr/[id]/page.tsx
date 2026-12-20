import type { Metadata } from "next";
import Link from "next/link";
import { ApproveQr } from "@/components/auth/ApproveQr";
import { requireUserPage } from "@/lib/auth/session";
import { qrForApproval } from "@/lib/auth/qr";
import { passkeyCount } from "@/lib/auth/users";

export const metadata: Metadata = { title: "Approve sign-in", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ApproveQrPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await requireUserPage(`/auth/qr/${id}`);
  const qr = await qrForApproval(id);
  return (
    <div className="mx-auto w-full max-w-md px-5 pt-14 pb-10 sm:pt-20">
      <div className="card p-7">
        {qr ? (
          <ApproveQr id={qr.id} pairCode={qr.pairCode} desktopAgent={qr.desktopAgent} hasPasskey={(await passkeyCount(user.id)) > 0} />
        ) : (
          <div className="text-center">
            <h1 className="text-2xl font-semibold text-ink">This code has expired</h1>
            <p className="mt-2 text-ink-2">Sign-in codes last two minutes. Make a new one on the other device and scan again.</p>
            <Link href="/learn" className="mt-6 inline-block text-sm text-ink-3 hover:text-ink">
              Back to learning →
            </Link>
          </div>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-ink-3">Signed in as {user.email}</p>
    </div>
  );
}
