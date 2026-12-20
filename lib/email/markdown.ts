import "server-only";
import { HEX } from "@/lib/palette";

/**
 * A deliberately small markdown for emails written in the admin. Safe by construction:
 * everything is HTML-escaped first, and links must be http(s).
 *
 *   paragraphs (blank line), **bold**, *italic*, [text](https://…),
 *   lines starting with "- " → bullet list, [[Button label|https://…]] → button,
 *   {{name}} {{first_name}} {{email}} {{site}} {{next_lesson}} {{next_lesson_url}} {{progress}}
 *   → personalised values (filled per recipient by campaignEmail() in queue.ts).
 */

const P = HEX.light;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : null);

export type Vars = Record<string, string>;

export function fillVars(s: string, vars: Vars) {
  return s.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? "");
}

function inline(s: string) {
  let out = esc(s);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text: string, url: string) => {
    const u = safeUrl(url.replace(/&amp;/g, "&"));
    return u ? `<a href="${esc(u)}" style="color:${P.signal};">${text}</a>` : text;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, `<strong style="color:${P.ink};">$1</strong>`);
  out = out.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
  return out;
}

const inlineText = (s: string) => s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1 ($2)").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1");

export function renderMarkdown(src: string, vars: Vars = {}): { html: string; text: string } {
  const filled = fillVars(src.replace(/\r\n/g, "\n"), vars).trim();
  const blocks = filled.split(/\n{2,}/);
  const html: string[] = [];
  const text: string[] = [];
  for (const block of blocks) {
    const lines = block.split("\n");
    const button = /^\[\[([^|\]]+)\|([^\]]+)\]\]$/.exec(block.trim());
    if (button) {
      const url = safeUrl(button[2].trim());
      if (url) {
        html.push(
          `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr><td style="background:${P.signal};border-radius:999px;"><a href="${esc(url)}" style="display:inline-block;padding:13px 26px;font:600 15px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${P.signalInk};text-decoration:none;">${esc(button[1].trim())} &rarr;</a></td></tr></table>`,
        );
        text.push(`${button[1].trim()}: ${url}`);
      }
      continue;
    }
    if (lines.every((l) => /^\s*-\s+/.test(l))) {
      const items = lines.map((l) => l.replace(/^\s*-\s+/, ""));
      html.push(`<ul style="margin:0 0 16px;padding-left:20px;">${items.map((i) => `<li style="margin:0 0 6px;">${inline(i)}</li>`).join("")}</ul>`);
      text.push(items.map((i) => `- ${inlineText(i)}`).join("\n"));
      continue;
    }
    html.push(`<p style="margin:0 0 16px;">${lines.map(inline).join("<br>")}</p>`);
    text.push(inlineText(block));
  }
  return { html: html.join("\n"), text: text.join("\n\n") };
}
