import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { open, revoke } from "@/lib/gmail";

export const dynamic = "force-dynamic";

// Removes the Gmail link and tells Google to cancel the permission.
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { data } = await supabase.from("gmail_links").select("token_enc").eq("user_id", user.id).maybeSingle();
  if (data?.token_enc) { try { await revoke(open(String(data.token_enc))); } catch { /* the link is removed anyway */ } }
  await supabase.from("gmail_links").delete().eq("user_id", user.id);
  return NextResponse.json({ ok: true });
}
