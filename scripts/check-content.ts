/**
 * Content checker. Run: npm run check:content [chapter-slug ...]
 *
 * For every lesson MDX file:
 *   1. compiles it with the real pipeline (catches MDX syntax errors),
 *   2. renders every step to HTML with the real components (catches unknown
 *      components and render-time crashes),
 *   3. runs its Python in order with local CPython — setup, every `run` cell,
 *      and for each exercise its solution followed by its tests — so a broken
 *      exercise or a test that the solution can't pass is caught before learners see it.
 *
 * Python checks need python3 with numpy + matplotlib installed. Skip with --no-python.
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { CHAPTERS } from "../content/curriculum";
import { compileLesson } from "../lib/mdx/compile";
import { getMdxComponents } from "../components/mdx/registry";

const args = process.argv.slice(2);
const noPython = args.includes("--no-python");
const only = args.filter((a) => !a.startsWith("--"));

type Block = { mode: string; code: string };

function pythonBlocks(src: string): Block[] {
  const re = /^```(?:python|py)[ \t]+(\w+)[^\n]*\n([\s\S]*?)^```/gm;
  const out: Block[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) out.push({ mode: m[1], code: m[2] });
  return out;
}

function pythonProgram(blocks: Block[]) {
  const parts: string[] = [
    "import os, sys\nos.environ['MPLBACKEND'] = 'Agg'\n__ns = {}\n",
    "def __run(label, code):\n    try:\n        exec(compile(code, label, 'exec'), __ns)\n    except Exception as e:\n        import traceback\n        print(f'FAIL {label}: {type(e).__name__}: {e}')\n        traceback.print_exc(limit=2)\n        sys.exit(1)\n",
  ];
  const setup = blocks.filter((b) => b.mode === "setup").map((b) => b.code).join("\n\n");
  if (setup) parts.push(`__run("setup", ${JSON.stringify(setup)})`);
  let ex = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.mode === "run") parts.push(`__run("run cell ${i}", ${JSON.stringify(b.code)})`);
    if (b.mode === "exercise") {
      ex++;
      const sol = blocks[i + 1]?.mode === "solution" ? blocks[i + 1] : blocks[i + 2]?.mode === "solution" ? blocks[i + 2] : null;
      const tests = blocks[i + 1]?.mode === "tests" ? blocks[i + 1] : blocks[i + 2]?.mode === "tests" ? blocks[i + 2] : null;
      if (sol) parts.push(`__run("exercise ${ex} solution", ${JSON.stringify(sol.code)})`);
      else parts.push(`__run("exercise ${ex} starter", ${JSON.stringify(b.code)})`);
      if (tests && sol) parts.push(`__run("exercise ${ex} tests", ${JSON.stringify(tests.code)})`);
      if (tests && !sol) parts.push(`print("WARN exercise ${ex} has tests but no solution")`);
    }
  }
  return parts.join("\n");
}

let failures = 0;
let checked = 0;

async function main() {
  for (const ch of CHAPTERS) {
    if (only.length && !only.includes(ch.slug)) continue;
    for (const l of ch.lessons) {
      const file = path.join(process.cwd(), "content", "chapters", ch.slug, `${l.slug}.mdx`);
      const id = `${ch.slug}/${l.slug}`;
      if (!fs.existsSync(file)) {
        console.log(`·  ${id} (not written yet)`);
        continue;
      }
      checked++;
      const src = fs.readFileSync(file, "utf8");
      const problems: string[] = [];
      try {
        const { Content, steps } = await compileLesson(src);
        if (steps.length < 2) problems.push(`only ${steps.length} step(s) — separate steps with --- on its own line`);
        const untitled = steps.filter((s) => !s.title).length;
        if (untitled) problems.push(`${untitled} step(s) without a heading`);
        try {
          renderToString(createElement(Content, { components: await getMdxComponents(ch.slug) }));
        } catch (e) {
          problems.push(`render: ${(e as Error).message.split("\n")[0]}`);
        }
        if (!noPython) {
          const blocks = pythonBlocks(src);
          if (blocks.length) {
            const res = spawnSync("python3", ["-c", pythonProgram(blocks)], { encoding: "utf8", timeout: 120_000 });
            if (res.status !== 0) problems.push(`python:\n${(res.stdout + res.stderr).trim().split("\n").slice(-8).join("\n")}`);
            else if (/WARN/.test(res.stdout)) problems.push(res.stdout.split("\n").filter((x) => x.startsWith("WARN")).join("\n"));
          }
        }
        if (problems.length) {
          failures++;
          console.log(`✗  ${id}\n   ${problems.join("\n   ")}`);
        } else {
          console.log(`✓  ${id}  (${steps.length} steps)`);
        }
      } catch (e) {
        failures++;
        console.log(`✗  ${id}\n   compile: ${(e as Error).message}`);
      }
    }
  }
  console.log(`\n${checked} lesson(s) checked, ${failures} with problems.`);
  process.exit(failures ? 1 : 0);
}

main();
