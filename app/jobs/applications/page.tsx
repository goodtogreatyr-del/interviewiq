import Link from "next/link";
import JobShell from "../shell";
import JobActions from "../job-actions";
import { getJobStudent } from "@/lib/jobs/student";
import { applyHref, MAX_SELECTED, PORTAL_NAMES } from "@/lib/jobs/board";

export const dynamic = "force-dynamic";

type Row = { job_id: string; applied: boolean; applied_at: string | null; resume_role: string | null; saved: boolean; clicks: number; updated_at: string; jobs: { title: string; company: string; city: string; portal: string; closed: boolean } | null };

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const { supabase } = await getJobStudent();
  const { data, error } = await supabase.from("job_student_actions").select("job_id, applied, applied_at, resume_role, saved, clicks, updated_at, jobs(title, company, city, portal, closed)").order("updated_at", { ascending: false }).limit(500);
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.jobs);
  const groups = [
    { id: "applied", label: "Applied", rows: rows.filter((r) => r.applied).sort((a, b) => (b.applied_at ?? b.updated_at).localeCompare(a.applied_at ?? a.updated_at)), empty: "Jobs you apply to will be listed here with the date and the resume you used." },
    { id: "open", label: "Opened, not applied", rows: rows.filter((r) => !r.applied && r.clicks > 0 && !r.jobs!.closed), empty: "Nothing is waiting. Jobs you open without applying appear here." },
    { id: "saved", label: "Saved for later", rows: rows.filter((r) => !r.applied && r.saved && !r.jobs!.closed), empty: "Press Save on a job to keep it here." },
  ];
  const group = groups.find((g) => g.id === show) ?? groups[0];
  const regular = group.rows.filter((r) => !r.applied && r.jobs!.portal !== "linkedin_post").slice(0, MAX_SELECTED);
  return (
    <JobShell active="applications" title="My applications" note="Everything you applied to, opened or saved, in one place.">
      {error ? <p className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">Your applications could not be loaded. Refresh the page.</p> : (
        <>
          <nav aria-label="Application status" className="flex flex-wrap gap-2">{groups.map((g) => <Link key={g.id} href={`/jobs/applications?show=${g.id}`} aria-current={g.id === group.id ? "page" : undefined} className={`rounded-full border px-4 py-2 text-sm font-semibold ${g.id === group.id ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{g.label} <span className="opacity-70">{g.rows.length}</span></Link>)}</nav>
          {regular.length > 1 && <Link href={applyHref(regular.map((r) => r.job_id), "", `/jobs/applications?show=${group.id}`)} className="mt-4 inline-flex rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white">Apply to these {regular.length} jobs</Link>}
          {group.rows.length === 0 ? <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600"><p>{group.empty}</p><Link href="/jobs" className="mt-4 inline-block rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white">Find jobs</Link></div> : (
            <ul className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {group.rows.map((r) => (
                <li key={`${group.id}-${r.job_id}`} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0"><p className="font-semibold text-slate-900">{r.jobs!.title}</p><p className="text-sm text-slate-600">{r.jobs!.company} · {r.jobs!.city} · {PORTAL_NAMES[r.jobs!.portal] ?? r.jobs!.portal}{r.jobs!.closed && " · no longer on the board"}</p></div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!r.applied && r.jobs!.portal !== "linkedin_post" ? <Link href={applyHref([r.job_id], "", `/jobs/applications?show=${group.id}`)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Apply</Link> : <a href={`/api/jobs/go/${r.job_id}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600">Open job</a>}
                    <JobActions jobId={r.job_id} applied={r.applied} appliedAt={r.applied_at} resumeRole={r.resume_role} opened={r.clicks > 0} saved={r.saved} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </JobShell>
  );
}
