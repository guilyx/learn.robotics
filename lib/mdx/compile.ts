import fs from "node:fs/promises";
import path from "node:path";
import { compile, run } from "@mdx-js/mdx";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeShiki from "@shikijs/rehype";
import type { MDXContent } from "mdx/types";
import remarkLesson from "./remark-lesson.mjs";
import { HEX } from "../palette";

/** Shiki themes in the learn.robotics palettes (mirrored by the live editor through --code-* variables). */
function shikiTheme(name: string, type: "light" | "dark", P: (typeof HEX)["light"] | (typeof HEX)["dark"]) {
  return {
    name,
    type,
    colors: { "editor.background": "#00000000", "editor.foreground": P.codeFg },
    tokenColors: [
      { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: P.codeComment, fontStyle: "italic" } },
      { scope: ["keyword", "storage", "storage.type", "keyword.operator.logical"], settings: { foreground: P.codeKeyword } },
      { scope: ["string", "string.quoted"], settings: { foreground: P.codeString } },
      { scope: ["constant.numeric", "constant.language"], settings: { foreground: P.codeNumber } },
      { scope: ["entity.name.function", "support.function", "meta.function-call.generic"], settings: { foreground: P.codeFn } },
      { scope: ["support.type", "entity.name.type", "entity.name.class", "support.class"], settings: { foreground: P.codeBuiltin } },
      { scope: ["punctuation", "keyword.operator"], settings: { foreground: P.codePunct } },
      { scope: ["variable.parameter"], settings: { foreground: P.codeFg } },
    ],
  };
}
const lightTheme = shikiTheme("learn-robotics-whiteprint", "light", HEX.light);
const darkTheme = shikiTheme("learn-robotics-blueprint", "dark", HEX.dark);

export interface CompiledLesson {
  Content: MDXContent;
  steps: { title: string }[];
  setup: string;
}

export async function compileLesson(source: string): Promise<CompiledLesson> {
  const file = await compile(source, {
    outputFormat: "function-body",
    remarkPlugins: [remarkGfm, remarkMath, remarkLesson],
    rehypePlugins: [
      [rehypeKatex, { strict: "ignore" }],
      [rehypeShiki, { themes: { light: lightTheme, dark: darkTheme }, defaultColor: "light", defaultLanguage: "text", fallbackLanguage: "text" }],
    ],
  });
  const mod = await run(file, { ...runtime, baseUrl: import.meta.url });
  const data = file.data as { steps?: { title: string }[]; setup?: string };
  return { Content: mod.default, steps: data.steps ?? [], setup: data.setup ?? "" };
}

export const lessonPath = (chapter: string, lesson: string) =>
  path.join(process.cwd(), "content", "chapters", chapter, `${lesson}.mdx`);

export async function readLessonSource(chapter: string, lesson: string) {
  try {
    return await fs.readFile(lessonPath(chapter, lesson), "utf8");
  } catch {
    return null;
  }
}

export async function loadLesson(chapter: string, lesson: string) {
  const source = await readLessonSource(chapter, lesson);
  if (source === null) return null;
  return compileLesson(source);
}
