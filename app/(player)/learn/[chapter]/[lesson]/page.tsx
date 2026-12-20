import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ALL_LESSONS, getLesson, lessonId, neighbours } from "@/content/curriculum";
import { loadLesson } from "@/lib/mdx/compile";
import { availableLessons } from "@/lib/content";
import { getMdxComponents } from "@/components/mdx/registry";
import { LessonPlayer } from "@/components/lesson/LessonPlayer";

export const dynamicParams = false;

export function generateStaticParams() {
  const ready = new Set(availableLessons());
  return ALL_LESSONS.filter((l) => ready.has(l.id)).map((l) => ({ chapter: l.chapter.slug, lesson: l.lesson.slug }));
}

type Params = { params: Promise<{ chapter: string; lesson: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { chapter, lesson } = await params;
  const found = getLesson(chapter, lesson);
  return { title: found ? `${found.lesson.title} — ${found.chapter.title}` : "Lesson" };
}

export default async function LessonPage({ params }: Params) {
  const { chapter: chapterSlug, lesson: lessonSlug } = await params;
  const found = getLesson(chapterSlug, lessonSlug);
  if (!found) notFound();
  const compiled = await loadLesson(chapterSlug, lessonSlug);
  if (!compiled) notFound();

  const { chapter, lesson, index } = found;
  const { next } = neighbours(chapterSlug, lessonSlug);
  const ready = new Set(availableLessons());
  const { Content, steps, setup } = compiled;
  const components = await getMdxComponents(chapterSlug);

  return (
    <LessonPlayer
      lessonId={lessonId(chapterSlug, lessonSlug)}
      chapter={{ slug: chapter.slug, number: chapter.number, title: chapter.title }}
      lesson={{ slug: lesson.slug, title: lesson.title, kind: lesson.kind, minutes: lesson.minutes, index, count: chapter.lessons.length }}
      steps={steps}
      setup={setup}
      next={
        next && ready.has(next.id)
          ? {
              href: `/learn/${next.chapter.slug}/${next.lesson.slug}`,
              title: next.lesson.title,
              chapterTitle: next.chapter.title,
              newChapter: next.chapter.slug !== chapterSlug,
            }
          : undefined
      }
    >
      <Content components={components} />
    </LessonPlayer>
  );
}
