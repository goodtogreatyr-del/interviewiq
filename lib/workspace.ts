import type { SupabaseClient, User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Workspace = { supabase: SupabaseClient; user: User; collegeId: string; collegeName: string; role: string; isLeader: boolean };

// Who is asking, and for which college. College data is never combined: an account linked to two colleges is stopped.
export async function getWorkspace(): Promise<{ ok: true; workspace: Workspace } | { ok: false; title: string; message: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships, error } = await supabase.from("college_memberships").select("college_id, role").eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head", "placement_staff"]).limit(2);
  if (error || !memberships?.length) return { ok: false, title: "Placement workspace unavailable", message: "This page is for the placement team. Sign in with a placement-team account, or ask your college administrator for access." };
  if (memberships.length > 1) return { ok: false, title: "Choose an institution", message: "This account is linked to more than one college, so no college's data is shown here." };
  const { college_id: collegeId, role } = memberships[0] as { college_id: string; role: string };
  const { data: college } = await supabase.from("colleges").select("name").eq("id", collegeId).maybeSingle();
  return { ok: true, workspace: { supabase, user, collegeId, collegeName: college?.name ?? "College workspace", role, isLeader: role !== "placement_staff" } };
}
