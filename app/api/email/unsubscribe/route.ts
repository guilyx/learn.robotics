import { NextResponse } from "next/server";
import { unsubscribe, verifyUnsubscribe, type EmailCategory } from "@/lib/email/send";
import { requestOrigin } from "@/lib/auth/request";

/**
 * One-click unsubscribe (RFC 8058): mail providers POST here from the List-Unsubscribe header.
 * Our own confirmation page also posts here. Signed links, so no session is needed.
 * GET never changes anything (link scanners pre-fetch URLs); it redirects to the confirmation page.
 */
function params(req: Request) {
  const q = new URL(req.url).searchParams;
  return { u: q.get("u") ?? "", c: q.get("c") ?? "", s: q.get("s") ?? "", q };
}

export async function POST(req: Request) {
  const { u, c, s, q } = params(req);
  if (!verifyUnsubscribe(u, c, s)) return NextResponse.json({ error: "Invalid link." }, { status: 400 });
  await unsubscribe(u, c as EmailCategory);
  const fromForm = (req.headers.get("content-type") ?? "").includes("form") && !(await req.clone().text()).includes("One-Click");
  if (fromForm) return NextResponse.redirect(`${await requestOrigin()}/email/unsubscribe?${q}&done=1`, 303);
  return NextResponse.json({ ok: true });
}

export async function GET(req: Request) {
  return NextResponse.redirect(`${await requestOrigin()}/email/unsubscribe?${params(req).q}`);
}
