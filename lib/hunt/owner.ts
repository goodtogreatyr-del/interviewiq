import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type OwnerCtx = { supabase: Awaited<ReturnType<typeof createClient>>; userId: string };

// Platform owner = a row in platform_admins (added by SQL only). Everyone else is read-only on Stack 2 and 3.
export async function ownerContext(): Promise<OwnerCtx | NextResponse> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { data } = await supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!data) return NextResponse.json({ error: "Only the platform owner can do this." }, { status: 403 });
  return { supabase, userId: user.id };
}
