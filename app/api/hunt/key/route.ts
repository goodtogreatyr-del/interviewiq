import { NextResponse } from "next/server";
import { huntContext } from "@/lib/hunt/auth";
import { apollo } from "@/lib/hunt/apollo";
import { encryptKey } from "@/lib/hunt/crypto";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ctx = await huntContext({ leaderOnly: true });
  if (ctx instanceof NextResponse) return ctx;
  const body = (await request.json().catch(() => ({}))) as { key?: string; clear?: boolean };

  if (body.clear) {
    const { error } = await ctx.supabase.from("hunt_settings").upsert(
      { college_id: ctx.collegeId, apollo_key_enc: null, key_hint: null, updated_by: ctx.userId, updated_at: new Date().toISOString() },
      { onConflict: "college_id" }
    );
    if (error) return NextResponse.json({ error: "Could not remove the key." }, { status: 500 });
    return NextResponse.json({ ok: true, removed: true });
  }

  const key = (body.key ?? "").trim();
  if (key.length < 12 || key.length > 200 || /\s/.test(key)) return NextResponse.json({ error: "That does not look like an Apollo API key." }, { status: 400 });

  // A free search call proves the key is accepted (costs no credits).
  const test = await apollo(key, "POST", "/mixed_people/api_search", { person_titles: ["hr"], per_page: 1 });
  if (!test.ok && (test.status === 401 || test.status === 403)) {
    return NextResponse.json({ error: test.error ?? "Apollo did not accept this key." }, { status: 400 });
  }

  let enc: string;
  try { enc = encryptKey(key); } catch { return NextResponse.json({ error: "Server secret is not set up." }, { status: 500 }); }
  const { error } = await ctx.supabase.from("hunt_settings").upsert(
    { college_id: ctx.collegeId, apollo_key_enc: enc, key_hint: key.slice(-4), updated_by: ctx.userId, updated_at: new Date().toISOString() },
    { onConflict: "college_id" }
  );
  if (error) return NextResponse.json({ error: "Could not save the key." }, { status: 500 });
  return NextResponse.json({ ok: true, hint: key.slice(-4), warning: test.ok ? undefined : test.error });
}
