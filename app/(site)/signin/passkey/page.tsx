import type { Metadata } from "next";
import { AddPasskeyPrompt } from "@/components/auth/AddPasskeyPrompt";
import { requireUserPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Add a passkey" };
export const dynamic = "force-dynamic";

export default async function AddPasskeyPage({ searchParams }: { searchParams: Promise<{ next?: string; welcome?: string }> }) {
  const { next, welcome } = await searchParams;
  await requireUserPage("/signin/passkey");
  return <AddPasskeyPrompt next={next} welcome={welcome === "1"} />;
}
