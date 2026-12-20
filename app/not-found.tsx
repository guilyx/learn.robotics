import Link from "next/link";
import { LogoMark } from "@/components/brand/Logo";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <LogoMark animated className="mx-auto size-20 text-ink" />
        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-ink">This place isn&apos;t on the map.</h1>
        <p className="mt-2 text-ink-3">That page doesn&apos;t exist (yet).</p>
        <Link href="/learn" className="mt-8 inline-flex h-11 items-center rounded-full bg-signal px-6 font-semibold text-signal-ink">
          Back to your journey
        </Link>
      </div>
    </main>
  );
}
