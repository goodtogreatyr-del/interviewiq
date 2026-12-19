import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { decryptKey } from "@/lib/hunt/crypto";

export type HuntCtx = { supabase: Awaited<ReturnType<typeof createClient>>; userId: string; collegeId: string; isLeader: boolean };

export async function huntContext(opts: { leaderOnly?: boolean } = {}): Promise<HuntCtx | NextResponse> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { data: memberships } = await supabase
    .from("college_memberships")
    .select("college_id, role")
    .eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head", "placement_staff"]);
  if (!memberships?.length) return NextResponse.json({ error: "Placement Hunt is for the placement team only." }, { status: 403 });
  const colleges = new Set(memberships.map((m) => m.college_id as string));
  if (colleges.size > 1) return NextResponse.json({ error: "This account is linked to more than one college." }, { status: 409 });
  const isLeader = memberships.some((m) => m.role === "college_admin" || m.role === "placement_head");
  if (opts.leaderOnly && !isLeader) return NextResponse.json({ error: "Only the admin or placement head can do this." }, { status: 403 });
  return { supabase, userId: user.id, collegeId: memberships[0].college_id as string, isLeader };
}

export async function collegeApolloKey(ctx: HuntCtx): Promise<string | NextResponse> {
  const { data } = await ctx.supabase.from("hunt_settings").select("apollo_key_enc").eq("college_id", ctx.collegeId).maybeSingle();
  const enc = data?.apollo_key_enc as string | null | undefined;
  if (!enc) return NextResponse.json({ error: "No Apollo key is saved for your college yet. The admin can add it under Settings." }, { status: 400 });
  try {
    return decryptKey(enc);
  } catch {
    return NextResponse.json({ error: "The saved Apollo key could not be read. Please save it again." }, { status: 400 });
  }
}
