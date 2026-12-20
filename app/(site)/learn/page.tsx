import type { Metadata } from "next";
import { Journey } from "@/components/journey/Journey";
import { availableLessons } from "@/lib/content";

export const metadata: Metadata = { title: "Your journey" };

export default function LearnPage() {
  return <Journey available={availableLessons()} />;
}
