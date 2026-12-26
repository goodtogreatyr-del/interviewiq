import { randomBytes } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authUrl, gmailConfigured } from "@/lib/gmail";

export const dynamic = "force-dynamic";

// Sends the student to Google to allow sending mail from their Gmail. The state cookie proves the answer is theirs.
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  const back = request.nextUrl.searchParams.get("back") ?? "/jobs?type=hot";
  const safeBack = /^\/(jobs|board)(\/|\?|$)/.test(back) ? back : "/jobs?type=hot";
  if (!gmailConfigured()) return NextResponse.redirect(new URL(`${safeBack}${safeBack.includes("?") ? "&" : "?"}gmail=off`, request.url));
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authUrl(state));
  const opts = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/api/gmail", maxAge: 600 };
  res.cookies.set("gmail_state", state, opts);
  res.cookies.set("gmail_back", safeBack, opts);
  return res;
}
