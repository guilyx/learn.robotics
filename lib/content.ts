import fs from "node:fs";
import path from "node:path";
import { ALL_LESSONS } from "@/content/curriculum";

/** Which lessons have an MDX file yet (server only, evaluated at build time). */
export function availableLessons(): string[] {
  const root = path.join(process.cwd(), "content", "chapters");
  return ALL_LESSONS.filter(({ chapter, lesson }) =>
    fs.existsSync(path.join(root, chapter.slug, `${lesson.slug}.mdx`)),
  ).map((l) => l.id);
}
