/**
 * Step titles for every lesson, read straight from the MDX (no compile).
 * Mirrors how lib/mdx/remark-lesson.mjs splits a lesson: top-level `---` breaks start a new
 * step, `python setup` fences are hoisted out first, and a step's title is its first heading
 * (or the first component with a title="").
 *
 * Plain Node (no "server-only") so scripts/seed-demo.ts can use it too.
 */
import fs from "node:fs";
import path from "node:path";
import { createProcessor } from "@mdx-js/mdx";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

interface MdNode {
  type: string;
  value?: unknown;
  lang?: string | null;
  meta?: string | null;
  children?: MdNode[];
  attributes?: { name?: string; value?: unknown }[];
}

const cache = new Map<string, { mtime: number; titles: string[] }>();
let processor: ReturnType<typeof createProcessor> | null = null;

const text = (n: MdNode): string =>
  typeof n.value === "string" ? n.value : Array.isArray(n.children) ? n.children.map(text).join("") : "";

const isSetup = (n: MdNode) => n.type === "code" && (n.lang === "python" || n.lang === "py") && /^setup\b/.test(n.meta ?? "");

function titlesOf(source: string): string[] {
  processor ??= createProcessor({ remarkPlugins: [remarkGfm, remarkMath] });
  const tree = processor.parse(source) as unknown as MdNode;
  const groups: MdNode[][] = [[]];
  for (const node of tree.children ?? []) {
    if (node.type === "mdxjsEsm" || isSetup(node)) continue;
    if (node.type === "thematicBreak") groups.push([]);
    else groups[groups.length - 1].push(node);
  }
  return groups
    .filter((g) => g.length > 0)
    .map((g) => {
      const heading = g.find((n) => n.type === "heading");
      if (heading) return text(heading).trim();
      for (const n of g) {
        const t = n.type === "mdxJsxFlowElement" && n.attributes?.find((a) => a.name === "title" && typeof a.value === "string");
        if (t) return String(t.value);
      }
      return "";
    });
}

/** Step titles for a lesson, or null when its MDX doesn't exist yet. Cached by file mtime. */
export function lessonStepTitles(chapter: string, lesson: string): string[] | null {
  const file = path.join(process.cwd(), "content", "chapters", chapter, `${lesson}.mdx`);
  let mtime: number;
  try {
    mtime = fs.statSync(file).mtimeMs;
  } catch {
    return null;
  }
  const hit = cache.get(file);
  if (hit && hit.mtime === mtime) return hit.titles;
  let titles: string[];
  try {
    titles = titlesOf(fs.readFileSync(file, "utf8"));
  } catch {
    // A lesson that doesn't parse still shows up, just without step titles.
    titles = [];
  }
  cache.set(file, { mtime, titles });
  return titles;
}
