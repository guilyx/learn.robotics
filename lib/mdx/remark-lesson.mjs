/**
 * remark-lesson
 *
 * Turns a plain MDX lesson into the step-by-step format the player expects.
 *
 *  1. `---` (thematic break) at the top level splits the lesson into steps.
 *     Each group is wrapped in <Step index="n">. The first heading in a step
 *     becomes its title (used by the progress bar).
 *
 *  2. Python fences become live code:
 *       ```python run [title="..."] [autorun]   → <CodeCell/>
 *       ```python exercise [title="..."] [hint="..."]
 *       ```python tests                          (attached to the exercise above)
 *       ```python solution                       (attached to the exercise above)
 *                                                → <CodeChallenge/>
 *       ```python setup                          → hidden, hoisted, runs once per lesson
 *     Any other ```python fence stays a static, highlighted code block.
 *
 * Results land in file.data: { steps: [{ title }], setup: string }.
 */

/** @param {string | null | undefined} meta */
function parseMeta(meta) {
  const out = { mode: "", flags: new Set(), attrs: {} };
  if (!meta) return out;
  const re = /(\w+)="([^"]*)"|(\w+)/g;
  let m;
  let first = true;
  while ((m = re.exec(meta))) {
    if (m[1]) out.attrs[m[1]] = m[2];
    else if (first) out.mode = m[3];
    else out.flags.add(m[3]);
    first = false;
  }
  return out;
}

const attr = (name, value) => ({ type: "mdxJsxAttribute", name, value: String(value) });

const jsx = (name, attributes, children = []) => ({
  type: "mdxJsxFlowElement",
  name,
  attributes,
  children,
});

function toText(node) {
  if (!node) return "";
  if (typeof node.value === "string") return node.value;
  if (Array.isArray(node.children)) return node.children.map(toText).join("");
  return "";
}

const isPy = (n) => n && n.type === "code" && (n.lang === "python" || n.lang === "py");

function transformCode(parent, file) {
  if (!parent || !Array.isArray(parent.children)) return;
  const kids = parent.children;
  for (let i = 0; i < kids.length; i++) {
    const node = kids[i];
    if (isPy(node)) {
      const meta = parseMeta(node.meta);
      if (meta.mode === "setup") {
        file.data.setup = (file.data.setup ? file.data.setup + "\n\n" : "") + node.value;
        kids.splice(i, 1);
        i--;
        continue;
      }
      if (meta.mode === "run") {
        const attributes = [attr("code", node.value)];
        if (meta.attrs.title) attributes.push(attr("title", meta.attrs.title));
        if (meta.flags.has("autorun")) attributes.push(attr("autorun", "true"));
        kids[i] = jsx("CodeCell", attributes);
        continue;
      }
      if (meta.mode === "exercise") {
        const attributes = [attr("code", node.value)];
        if (meta.attrs.title) attributes.push(attr("title", meta.attrs.title));
        if (meta.attrs.hint) attributes.push(attr("hint", meta.attrs.hint));
        // Gobble the tests / solution fences that follow.
        let j = i + 1;
        while (j < kids.length && isPy(kids[j])) {
          const m = parseMeta(kids[j].meta);
          if (m.mode !== "tests" && m.mode !== "solution") break;
          attributes.push(attr(m.mode, kids[j].value));
          j++;
        }
        kids.splice(i, j - i, jsx("CodeChallenge", attributes));
        continue;
      }
      if (meta.mode === "tests" || meta.mode === "solution") {
        file.message(`Orphan \`python ${meta.mode}\` block (no exercise right before it)`, node);
      }
    }
    if (node && Array.isArray(node.children)) transformCode(node, file);
  }
}

export default function remarkLesson() {
  return (tree, file) => {
    file.data.setup = "";
    transformCode(tree, file);

    const esm = [];
    const groups = [[]];
    for (const node of tree.children) {
      if (node.type === "mdxjsEsm") esm.push(node);
      else if (node.type === "thematicBreak") groups.push([]);
      else groups[groups.length - 1].push(node);
    }
    const steps = groups.filter((g) => g.length > 0);

    file.data.steps = steps.map((g) => {
      const heading = g.find((n) => n.type === "heading");
      if (heading) return { title: toText(heading).trim() };
      // Fall back to the first component with a title="" (e.g. <Milestone title="…">).
      for (const n of g) {
        const t = n.type === "mdxJsxFlowElement" && n.attributes?.find((a) => a.name === "title" && typeof a.value === "string");
        if (t) return { title: t.value };
      }
      return { title: "" };
    });

    tree.children = [
      ...esm,
      ...steps.map((g, index) => jsx("Step", [attr("index", index)], g)),
    ];
  };
}
