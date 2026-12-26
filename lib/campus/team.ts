import { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

// The signed-in placement-team member and their college, or null.
export async function teamMember(supabase: Client): Promise<{ userId: string; collegeId: string; role: string } | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("college_memberships").select("college_id, role").eq("user_id", user.id).in("role", ["college_admin", "placement_head", "placement_staff"]);
  const rows = (data ?? []).sort((a, b) => ["college_admin", "placement_head", "placement_staff"].indexOf(String(a.role)) - ["college_admin", "placement_head", "placement_staff"].indexOf(String(b.role)));
  return rows[0] ? { userId: user.id, collegeId: String(rows[0].college_id), role: String(rows[0].role) } : null;
}
