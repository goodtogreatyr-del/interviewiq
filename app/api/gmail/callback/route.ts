import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAppError } from "@/lib/errors";
import { exchange, gmailConfigured, revoke, seal } from "@/lib/gmail";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const back = request.cookies.get("gmail_back")?.value ?? "/jobs?type=hot";
  const safeBack = /^\/(jobs|board)(\/|\?|$)/.test(back) ? back : "/jobs?type=hot";
  const done = (result: string) => {
    const res = NextResponse.redirect(new URL(`${safeBack}${safeBack.includes("?") ? "&" : "?"}gmail=${result}`, request.url));
    res.cookies.delete({ name: "gmail_state", path: "/api/gmail" });
    res.cookies.delete({ name: "gmail_back", path: "/api/gmail" });
    return res;
  };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  if (!gmailConfigured()) return done("off");
  const p = request.nextUrl.searchParams;
  if (p.get("error")) return done("cancelled");
  const state = request.cookies.get("gmail_state")?.value;
  if (!state || state !== p.get("state") || !p.get("code")) return done("failed");
  try {
    const got = await exchange(p.get("code")!);
    if (!got.canSend) { if (got.refresh) await revoke(got.refresh); return done("nosend"); }
    if (!got.refresh || !got.email) return done("failed");
    const { error } = await supabase.rpc("gmail_link_save", { p_email: got.email, p_token_enc: seal(got.refresh) });
    if (error) { await revoke(got.refresh); return done("failed"); }
    return done("connected");
  } catch (e) {
    await logAppError(supabase, "gmail-connect", e instanceof Error ? e.message.slice(0, 200) : "Failed", "");
    return done("failed");
  }
}
