import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// The home page never shows data of its own: it sends each visitor to the right place.
export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: memberships } = await supabase
    .from("college_memberships")
    .select("role")
    .eq("user_id", user.id);

  const roles = (memberships ?? []).map((membership) => membership.role);
  if (roles.includes("college_admin") || roles.includes("placement_head") || roles.includes("placement_staff")) {
    redirect("/workspace/overview");
  }
  if (roles.includes("student")) redirect("/student");
  redirect("/login");
}
