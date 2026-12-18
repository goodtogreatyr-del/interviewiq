import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ batch?: string; show?: string }>;

type Student = { id: string; full_name: string | null; batch_id: string | null };
type Action = {
  student_id: string;
  job_id: string;
  clicks: number | null;
  applied: boolean | null;
  saved: boolean | null;
  last_click_at: string | null;
  updated_at: string | null;
};

const PORTALS: Record<string, string> = { naukri: "Naukri", linkedin: "LinkedIn", iimjobs: "iimjobs", linkedin_post: "LinkedIn post" };

function pct(a: number, b: number) {
  return b === 0 ? "0%" : `${Math.round((a / b) * 100)}%`;
}

function when(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export default async function JobsAnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  const { batch = "all", show = "all" } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: memberships } = await supabase.from("college_memberships").select("college_id, role").eq("user_id", user.id);
  const team = (memberships ?? []).find((m) => ["college_admin", "placement_head", "placement_staff"].includes(m.role as string));
  if (!team) redirect("/");
  const collegeId = team.college_id as string;

  const [studentsRes, batchesRes, actionsRes] = await Promise.all([
    supabase.from("student_profiles").select("id, full_name, batch_id").eq("college_id", collegeId).limit(5000),
    supabase.from("college_batches").select("id, name").eq("college_id", collegeId),
    supabase
      .from("job_student_actions")
      .select("student_id, job_id, clicks, applied, saved, last_click_at, updated_at")
      .eq("college_id", collegeId)
      .limit(20000),
  ]);

  const students = (studentsRes.data ?? []) as Student[];
  const actions = (actionsRes.data ?? []) as Action[];
  const batchName = new Map<string, string>((batchesRes.data ?? []).map((b) => [b.id as string, b.name as string]));
  const nameOfBatch = (id: string | null) => (id ? batchName.get(id) ?? "Unknown batch" : "No batch");

  // per student roll-up
  const per = new Map<string, { clicks: number; applied: number; saved: number; last: string | null }>();
  for (const a of actions) {
    const cur = per.get(a.student_id) ?? { clicks: 0, applied: 0, saved: 0, last: null };
    cur.clicks += a.clicks ?? 0;
    if (a.applied) cur.applied += 1;
    if (a.saved) cur.saved += 1;
    const t = a.last_click_at ?? a.updated_at;
    if (t && (!cur.last || t > cur.last)) cur.last = t;
    per.set(a.student_id, cur);
  }

  const rows = students.map((s) => {
    const p = per.get(s.id) ?? { clicks: 0, applied: 0, saved: 0, last: null };
    const status = p.applied > 0 ? "applied" : p.clicks > 0 || p.saved > 0 ? "browsing" : "none";
    return { ...s, ...p, status, batch: nameOfBatch(s.batch_id) };
  });

  // batch roll-up (always across all students)
  const batchMap = new Map<string, { name: string; students: number; browsing: number; applied: number; clicks: number; appliedJobs: number }>();
  for (const r of rows) {
    const key = r.batch_id ?? "none";
    const cur = batchMap.get(key) ?? { name: r.batch, students: 0, browsing: 0, applied: 0, clicks: 0, appliedJobs: 0 };
    cur.students += 1;
    if (r.status === "applied") cur.applied += 1;
    if (r.status !== "none") cur.browsing += 1;
    cur.clicks += r.clicks;
    cur.appliedJobs += r.applied;
    batchMap.set(key, cur);
  }
  const batchRows = [...batchMap.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => a.name.localeCompare(b.name));

  const totalStudents = rows.length;
  const engaged = rows.filter((r) => r.status !== "none").length;
  const appliedStudents = rows.filter((r) => r.status === "applied").length;
  const notApplied = totalStudents - appliedStudents;
  const totalClicks = rows.reduce((n, r) => n + r.clicks, 0);
  const totalApplications = rows.reduce((n, r) => n + r.applied, 0);

  // student list with filters
  const filtered = rows
    .filter((r) => batch === "all" || (batch === "none" ? !r.batch_id : r.batch_id === batch))
    .filter((r) => show === "all" || (show === "applied" && r.status === "applied") || (show === "not_applied" && r.status !== "applied") || (show === "none" && r.status === "none"))
    .sort((a, b) => b.applied - a.applied || b.clicks - a.clicks || (a.full_name ?? "").localeCompare(b.full_name ?? ""));

  // top jobs
  const perJob = new Map<string, { clicks: number; applied: number; students: Set<string> }>();
  for (const a of actions) {
    const cur = perJob.get(a.job_id) ?? { clicks: 0, applied: 0, students: new Set<string>() };
    cur.clicks += a.clicks ?? 0;
    if (a.applied) cur.applied += 1;
    cur.students.add(a.student_id);
    perJob.set(a.job_id, cur);
  }
  const topIds = [...perJob.entries()].sort((a, b) => b[1].applied - a[1].applied || b[1].clicks - a[1].clicks).slice(0, 8).map(([id]) => id);
  const { data: topJobsData } = topIds.length
    ? await supabase.from("jobs").select("id, title, company, portal, city").in("id", topIds)
    : { data: [] as { id: string; title: string; company: string; portal: string; city: string }[] };
  const jobById = new Map((topJobsData ?? []).map((j) => [j.id as string, j]));

  const q = (b: string, s: string) => `/jobs/analytics?batch=${b}&show=${s}`;
  const chip = (active: boolean) => `rounded-full px-3 py-1.5 text-xs font-semibold border ${active ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300"}`;

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 py-8 md:px-10">
      <div className="mx-auto max-w-6xl">
        <Link href="/jobs/admin" className="text-sm font-semibold text-slate-500 hover:text-indigo-600">← Job Search setup</Link>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-slate-900">Job Search activity</h1>
        <p className="mt-1 text-sm text-slate-500">Who opened jobs, who applied and who has not started. Counts come from the Apply and “I applied” buttons on the student job board.</p>

        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ["Students", totalStudents, "text-slate-900"],
            ["Looked at jobs", engaged, "text-indigo-700"],
            ["Applied (1+ job)", appliedStudents, "text-emerald-700"],
            ["Not applied yet", notApplied, "text-rose-700"],
            ["Apply clicks", totalClicks, "text-slate-900"],
          ].map(([label, value, color]) => (
            <div key={label as string} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</div>
              <div className={`mt-1 text-3xl font-extrabold ${color}`}>{value}</div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">{totalApplications} applications marked in total · {pct(appliedStudents, totalStudents)} of students have applied to at least one job.</p>

        <section className="mt-8">
          <h2 className="text-lg font-bold text-slate-900">Batch wise</h2>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-3">Batch</th><th className="px-4 py-3">Students</th><th className="px-4 py-3">Looked at jobs</th><th className="px-4 py-3">Applied</th><th className="px-4 py-3">Not applied</th><th className="px-4 py-3">Apply rate</th><th className="px-4 py-3">Apply clicks</th></tr>
              </thead>
              <tbody>
                {batchRows.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">No students yet.</td></tr>}
                {batchRows.map((b) => {
                  const rate = b.students === 0 ? 0 : (b.applied / b.students) * 100;
                  const tone = rate >= 50 ? "bg-emerald-50 text-emerald-800" : rate >= 20 ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-800";
                  return (
                    <tr key={b.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-semibold text-slate-900"><Link href={q(b.id, "all")} className="hover:text-indigo-600">{b.name}</Link></td>
                      <td className="px-4 py-3">{b.students}</td>
                      <td className="px-4 py-3">{b.browsing}</td>
                      <td className="px-4 py-3 font-semibold text-emerald-700">{b.applied}</td>
                      <td className="px-4 py-3 font-semibold text-rose-700">{b.students - b.applied}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>{pct(b.applied, b.students)}</span></td>
                      <td className="px-4 py-3">{b.clicks}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-bold text-slate-900">Student wise</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link href={q("all", show)} className={chip(batch === "all")}>All batches</Link>
            {batchRows.map((b) => (<Link key={b.id} href={q(b.id, show)} className={chip(batch === b.id)}>{b.name}</Link>))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {([["all", "Everyone"], ["applied", "Applied"], ["not_applied", "Not applied"], ["none", "Not started"]] as const).map(([k, label]) => (
              <Link key={k} href={q(batch, k)} className={chip(show === k)}>{label}</Link>
            ))}
            <span className="ml-1 text-xs text-slate-400">{filtered.length} students</span>
          </div>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Batch</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Jobs applied</th><th className="px-4 py-3">Apply clicks</th><th className="px-4 py-3">Saved</th><th className="px-4 py-3">Last activity</th></tr>
              </thead>
              <tbody>
                {filtered.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">No students match this filter.</td></tr>}
                {filtered.map((r) => {
                  const badge = r.status === "applied" ? ["Applied", "bg-emerald-100 text-emerald-800"] : r.status === "browsing" ? ["Browsing, not applied", "bg-amber-100 text-amber-800"] : ["Not started", "bg-rose-100 text-rose-800"];
                  return (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-semibold text-slate-900">{r.full_name ?? "Student"}</td>
                      <td className="px-4 py-3 text-slate-600">{r.batch}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${badge[1]}`}>{badge[0]}</span></td>
                      <td className="px-4 py-3">{r.applied}</td>
                      <td className="px-4 py-3">{r.clicks}</td>
                      <td className="px-4 py-3">{r.saved}</td>
                      <td className="px-4 py-3 text-slate-500">{when(r.last)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-8 pb-10">
          <h2 className="text-lg font-bold text-slate-900">Most popular jobs</h2>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-3">Job</th><th className="px-4 py-3">Company</th><th className="px-4 py-3">Portal</th><th className="px-4 py-3">Students</th><th className="px-4 py-3">Apply clicks</th><th className="px-4 py-3">Applied</th></tr>
              </thead>
              <tbody>
                {topIds.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">No student activity yet. It appears here once students click Apply or mark “I applied”.</td></tr>}
                {topIds.map((id) => {
                  const j = jobById.get(id);
                  const s = perJob.get(id)!;
                  return (
                    <tr key={id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-semibold text-slate-900">{j?.title ?? "Removed job"}</td>
                      <td className="px-4 py-3 text-slate-600">{j?.company ?? "—"}</td>
                      <td className="px-4 py-3 text-slate-600">{PORTALS[j?.portal ?? ""] ?? j?.portal ?? "—"}</td>
                      <td className="px-4 py-3">{s.students.size}</td>
                      <td className="px-4 py-3">{s.clicks}</td>
                      <td className="px-4 py-3 font-semibold text-emerald-700">{s.applied}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
