import { NextResponse } from "next/server";
import { verifyEmailLink } from "@/lib/auth/email-code";
import { assertSameOrigin, requestOrigin } from "@/lib/auth/request";

/** One-tap sign-in from the email, confirmed by a POST (link scanners only ever GET). */
export async function POST(req: Request) {
  const origin = await requestOrigin();
  try {
    await assertSameOrigin();
  } catch {
    return NextResponse.redirect(`${origin}/signin?error=link`, 303);
  }
  const form = await req.formData().catch(() => null);
  const token = String(form?.get("t") ?? "");
  const result = token ? await verifyEmailLink(token).catch(() => null) : null;
  if (!result) return NextResponse.redirect(`${origin}/signin?error=link`, 303);
  return NextResponse.redirect(`${origin}${result.isNew ? "/signin/passkey?welcome=1" : "/learn"}`, 303);
}
