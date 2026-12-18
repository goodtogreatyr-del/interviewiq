import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdminClient from "./admin-client";

export const dynamic = "force-dynamic";

export default async function JobsAdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships } = await supabase.from("college_memberships").select("role").eq("user_id", user.id);
  const roles = (memberships ?? []).map((m) => m.role as string);
  const isLeader = roles.includes("college_admin") || roles.includes("placement_head");
  const isTeam = isLeader || roles.includes("placement_staff");
  if (!isTeam) redirect("/");

  if (isLeader) await supabase.rpc("jobs_init"); // creates settings and the four actor slots on first visit

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 py-8 md:px-10">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="text-sm font-semibold text-slate-500 hover:text-indigo-600">← All apps</Link>
          <Link href="/jobs/analytics" className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Student activity →</Link>
        </div>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-slate-900">Job Search setup</h1>
        <p className="mt-1 text-sm text-slate-500">
          Pick the Apify actor for each portal, add keywords, cities and volume, then switch the student board on.
          {!isLeader && " You have view-only access."}
        </p>
        <AdminClient canEdit={isLeader} />
      </div>
    </main>
  );
}
