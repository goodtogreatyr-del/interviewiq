import Link from "next/link";
import { redirect } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { WorkspaceSidebar } from "@/components/workspace-shell";
import { createClient } from "@/lib/supabase/server";
import { getHealthSnapshot } from "@/lib/health/server";
import HealthPanel from "@/components/health-panel";

// System health for the placement team. Everything is read from the live database at request time.
export const dynamic = "force-dynamic";


export default async function SystemHealth() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: memberships } = await supabase
    .from("college_memberships").select("college_id, role").eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head"]).limit(1);
  const membership = memberships?.[0];
  if (!membership) {
    return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">System health is restricted</h1><p className="mt-2 text-sm leading-6 text-slate-600">Only a college administrator or placement head can open this page.</p><Link href="/workspace/overview" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Back to overview</Link></section></main>;
  }

  const snapshot = await getHealthSnapshot(supabase, membership.college_id as string);

  return <main className="min-h-screen bg-[#f6f7fb] md:flex">
    <WorkspaceSidebar active="/workspace/health" collegeName={snapshot.collegeName} email={user.email} />

    <section className="min-w-0 flex-1 px-5 py-7 md:px-9 md:py-9">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{snapshot.collegeName}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">System health</h1>
          <p className="mt-2 text-sm text-slate-500">Check this before a demo or a batch of interviews. Everything is read live, nothing is cached.</p>
        </div>
        <Link href="/workspace/health" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"><RefreshCw size={15}/> Refresh</Link>
      </header>
      <HealthPanel snapshot={snapshot} collegeId={membership.college_id as string} canManage />
    </section>
  </main>;
}
