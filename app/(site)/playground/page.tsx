import type { Metadata } from "next";
import { Notebook } from "@/components/code/Notebook";

export const metadata: Metadata = {
  title: "Playground",
  description: "A Python notebook that runs in your browser. NumPy and Matplotlib included.",
};

export default function PlaygroundPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 pt-12 sm:px-8 sm:pt-16">
      <p className="text-xs font-semibold tracking-[0.2em] text-ink-3 uppercase">Playground</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
        A notebook, <span className="display text-signal italic">no setup</span>.
      </h1>
      <p className="mt-4 mb-10 max-w-xl text-lg text-ink-2">
        Real Python running in your browser. Try ideas from the lessons, break things, plot things. It&apos;s saved
        as you go, and follows you to your other devices when you&apos;re signed in.
      </p>
      <Notebook />
    </div>
  );
}
