import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The campaign markdown (see lib/email/markdown.ts), rendered as React for the in-app copy.
 * Same small grammar as the email; built from elements, never raw HTML, so it's safe by construction.
 *   paragraphs, **bold**, *italic*, [text](https://… or /path), "- " lists, [[Button|url]]
 */

const okUrl = (u: string) => /^https?:\/\//i.test(u) || (u.startsWith("/") && !u.startsWith("//"));

/** Links to this site (absolute, as {{next_lesson_url}} makes them) become in-app paths. */
function local(href: string, sites: string[]) {
  for (const s of sites) if (s && (href === s || href.startsWith(`${s}/`))) return href.slice(s.length) || "/";
  return href;
}

function A({ href: raw, children, className, sites }: { href: string; children: ReactNode; className?: string; sites: string[] }) {
  const href = local(raw, sites);
  return href.startsWith("/") ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className} rel="noopener noreferrer" target="_blank">
      {children}
    </a>
  );
}

function inline(s: string, key: string, sites: string[]): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1] !== undefined) {
      out.push(
        okUrl(m[2]!) ? (
          <A key={k} href={m[2]!} sites={sites} className="text-signal underline underline-offset-2">
            {m[1]}
          </A>
        ) : (
          m[1]
        ),
      );
    } else if (m[3] !== undefined) {
      out.push(
        <strong key={k} className="font-semibold text-ink">
          {m[3]}
        </strong>,
      );
    } else {
      out.push(<em key={k}>{m[4]}</em>);
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export function MessageBody({ src, sites = [] }: { src: string; sites?: string[] }) {
  const blocks = src.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  return (
    <div className="space-y-4 text-[16px] leading-relaxed text-ink-2">
      {blocks.map((block, b) => {
        const button = /^\[\[([^|\]]+)\|([^\]]+)\]\]$/.exec(block.trim());
        if (button) {
          const url = button[2]!.trim();
          return okUrl(url) ? (
            <p key={b} className="pt-1">
              <A
                href={url}
                sites={sites}
                className="inline-flex h-11 items-center gap-1.5 rounded-full bg-signal px-5 text-sm font-semibold text-signal-ink transition hover:brightness-110"
              >
                {button[1]!.trim()} <span aria-hidden>→</span>
              </A>
            </p>
          ) : null;
        }
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*-\s+/.test(l)))
          return (
            <ul key={b} className="list-disc space-y-1.5 pl-5 marker:text-signal">
              {lines.map((l, i) => (
                <li key={i}>{inline(l.replace(/^\s*-\s+/, ""), `${b}-${i}`, sites)}</li>
              ))}
            </ul>
          );
        return (
          <p key={b}>
            {lines.map((l, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {inline(l, `${b}-${i}`, sites)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
