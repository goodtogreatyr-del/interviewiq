import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

// Public health check for an uptime monitor. It reports whether the app can reach the database and whether
// the keys the interviews need are configured. It returns no data, no counts and no secrets.
export async function GET() {
  const started = Date.now();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const checks: Record<string, boolean> = {
    database: false,
    openai_key: Boolean(process.env.OPENAI_API_KEY),
    apify_token: Boolean(process.env.APIFY_TOKEN),
    turn_relay: Boolean((process.env.TURN_URLS ?? process.env.NEXT_PUBLIC_TURN_URLS) && (process.env.TURN_USERNAME ?? process.env.NEXT_PUBLIC_TURN_USERNAME) && (process.env.TURN_CREDENTIAL ?? process.env.NEXT_PUBLIC_TURN_CREDENTIAL)),
  };

  if (url && key) {
    try {
      const supabase = createSupabaseClient(url, key, { auth: { persistSession: false } });
      // colleges is protected, so a signed-out read is refused. A refusal still proves the database answered;
      // only a transport failure or a missing table means it is actually down.
      const { error } = await supabase.from("colleges").select("id").limit(1);
      const answered = !error || ["42501", "PGRST301", "PGRST116"].includes(error.code ?? "") || /permission denied|JWT|row-level security/i.test(error.message ?? "");
      checks.database = answered;
    } catch {
      checks.database = false;
    }
  }

  // A missing TURN relay is not a fault: STUN handles most networks, so it does not make the app unhealthy.
  const healthy = checks.database && checks.openai_key;
  return NextResponse.json(
    { status: healthy ? "ok" : "degraded", checks, response_ms: Date.now() - started, time: new Date().toISOString() },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
