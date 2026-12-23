import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// The browser sends errors here; log_app_error decides whether to keep them (signed in, under the flood cap).
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { area?: string; message?: string; detail?: string };
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ ok: true });
    await supabase.rpc("log_app_error", {
      p_source: "client",
      p_area: String(body.area ?? "browser").slice(0, 80),
      p_message: String(body.message ?? "Unknown client error").slice(0, 500),
      p_detail: body.detail ? String(body.detail).slice(0, 2000) : null,
    });
  } catch {
    // Never let the reporter itself throw.
  }
  return NextResponse.json({ ok: true });
}
