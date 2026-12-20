import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CHAPTERS, getChapter } from "@/content/curriculum";
import { availableLessons } from "@/lib/content";
import { ChapterOverview } from "@/components/journey/ChapterOverview";

export const dynamicParams = false;

export function generateStaticParams() {
  return CHAPTERS.map((c) => ({ chapter: c.slug }));
}

type Params = { params: Promise<{ chapter: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const ch = getChapter((await params).chapter);
  return { title: ch ? `${ch.number}. ${ch.title}` : "Chapter", description: ch?.summary };
}

export default async function ChapterPage({ params }: Params) {
  const ch = getChapter((await params).chapter);
  if (!ch) notFound();
  return <ChapterOverview chapter={ch} available={availableLessons()} />;
}
