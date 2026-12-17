import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, GraduationCap, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import StudentDirectoryClient from "./student-directory-client";

type Batch = { id: string; name: string; start_year: number | null; end_year: number | null };

export const dynamic = "force-dynamic";

export default async function StudentDirectoryPage() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  // Do not silently pick an arbitrary college if an account belongs to more than one.
  const { data: memberships, error: membershipError } = await supabase
    .from("college_memberships")
    .select("college_id, role")
    .eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head", "placement_staff"])
    .limit(2);

  if (membershipError || !memberships?.length) {
    return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">Student workspace unavailable</h1><p className="mt-2 text-sm leading-6 text-slate-600">An active placement-team membership is required to view the student directory.</p><Link href="/login" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Return to login</Link></section></main>;
  }

  if (memberships.length > 1) {
    return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><section className="max-w-lg rounded-2xl border border-amber-200 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">Choose an institution</h1><p className="mt-2 text-sm leading-6 text-slate-600">This account is linked to more than one college. The institution switcher must be configured before opening a directory, so data is never mixed across colleges.</p><Link href="/workspace/overview" className="mt-5 inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Return to overview</Link></section></main>;
  }

  const membership = memberships[0];
  const [{ data: college }, { data: batches, error: batchError }] = await Promise.all([
    supabase.from("colleges").select("name").eq("id", membership.college_id).maybeSingle(),
    supabase.from("college_batches").select("id, name, start_year, end_year").eq("college_id", membership.college_id).order("start_year", { ascending: false, nullsFirst: false }).order("name"),
  ]);

  const initialBatches = (batchError ? [] : batches ?? []) as Batch[];
  const canManage = membership.role === "college_admin" || membership.role === "placement_head";

  return <main className="min-h-screen bg-[#f6f7fb]">
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5 md:px-8">
        <div className="flex items-center gap-3">
          <Link href="/workspace/overview" aria-label="Back to placement overview" className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"><ArrowLeft size={18}/></Link>
          <Link href="/workspace/overview" aria-label="INTERVIEWIQ placement overview" className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={22}/></div>
          <div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><p className="text-xs text-slate-400">Student directory</p></div></Link>
        </div>
        <Link href="/workspace/overview" className="text-sm font-semibold text-indigo-600">Placement overview</Link>
      </div>
    </header>
    <section className="mx-auto max-w-7xl px-5 py-8 md:px-8">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-medium text-slate-500">{college?.name ?? "College workspace"}</p><h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Student directory</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Search authorized student records, organize cohorts, and review interview readiness. Placement staff only see batches assigned to them.</p></div>
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"><ShieldCheck size={15}/> Access controlled by college role</div>
      </div>
      {batchError && <div role="alert" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Batch metadata could not be loaded. Refresh the page or ask an administrator to verify the database permissions.</div>}
      <StudentDirectoryClient collegeId={membership.college_id} role={membership.role} initialBatches={initialBatches} canManage={canManage}/>
      <footer className="mt-10 text-center text-xs text-slate-400">INTERVIEWIQ · Authorized student records · Readiness assessments are for practice and development, not automated hiring decisions.</footer>
    </section>
  </main>;
}
