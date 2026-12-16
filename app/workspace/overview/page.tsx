import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, ArrowUpRight, BarChart3, BookOpen, CheckCircle2, Clock3, GraduationCap, ShieldCheck, Users, Video } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

type Student = { id: string; full_name: string; specialization: string | null; admission_year: number | null; created_at: string };
type Session = { id: string; student_id: string; interview_type: string; status: string; created_at: string };
type Report = { id: string; interview_id: string; overall_score: number | null; created_at: string };

const nav = [
  ["Overview", "/workspace/overview", BarChart3],
  ["Students", "/workspace/students", Users],
  ["Interview activity", "/workspace/activity", Video],
  ["Analytics & reports", "/workspace/analytics", Activity],
  ["Interview tracks", "/workspace/tracks", BookOpen],
] as const;

function Metric({ label, value, note, icon: Icon }: { label: string; value: string | number; note: string; icon: React.ElementType }) {
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">{label}</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon size={18}/></span></div><div className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{value}</div><p className="mt-2 text-xs text-slate-500">{note}</p></article>;
}

export default async function PlacementOverview() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membership, error: membershipError } = await supabase
    .from("college_memberships")
    .select("college_id, role")
    .eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head", "placement_staff"])
    .maybeSingle();

  if (membershipError || !membership) {
    return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">Placement workspace unavailable</h1><p className="mt-2 text-sm leading-6 text-slate-600">An active placement-team membership is required to view institutional data. If you believe this is an error, contact your college administrator.</p><Link href="/login" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Return to login</Link></section></main>;
  }

  const [collegeResult, studentsResult, sessionsResult, reportsResult] = await Promise.all([
    supabase.from("colleges").select("name").eq("id", membership.college_id).maybeSingle(),
    supabase.from("student_profiles").select("id, full_name, specialization, admission_year, created_at").eq("college_id", membership.college_id).order("created_at", { ascending: false }).limit(1000),
    supabase.from("interview_sessions").select("id, student_id, interview_type, status, created_at").eq("college_id", membership.college_id).order("created_at", { ascending: false }).limit(5000),
    supabase.from("assessment_reports").select("id, interview_id, overall_score, created_at").eq("college_id", membership.college_id).order("created_at", { ascending: false }).limit(5000),
  ]);

  const queryError = collegeResult.error || studentsResult.error || sessionsResult.error || reportsResult.error;
  if (queryError) {
    console.error("Placement overview query failed", queryError);
    return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><section className="max-w-lg rounded-2xl border border-rose-200 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">Dashboard data could not be loaded</h1><p className="mt-2 text-sm leading-6 text-slate-600">Please refresh. If the problem continues, ask your administrator to verify the college database permissions.</p></section></main>;
  }

  const students = (studentsResult.data ?? []) as Student[];
  const sessions = (sessionsResult.data ?? []) as Session[];
  const reports = (reportsResult.data ?? []) as Report[];
  const studentById = new Map(students.map((student) => [student.id, student]));
  const reportByInterview = new Map(reports.map((report) => [report.interview_id, report]));
  const completed = sessions.filter((session) => session.status === "completed");
  const pending = sessions.filter((session) => session.status === "scheduled" || session.status === "in_progress");
  const scores = reports.map((report) => Number(report.overall_score)).filter((score) => Number.isFinite(score));
  const average = scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null;
  const completionRate = sessions.length ? Math.round((completed.length / sessions.length) * 100) : 0;
  const specializationMap = new Map<string, { total: number; count: number }>();
  for (const report of reports) {
    const session = sessions.find((item) => item.id === report.interview_id);
    const student = session ? studentById.get(session.student_id) : undefined;
    const key = student?.specialization || "Not specified";
    const current = specializationMap.get(key) ?? { total: 0, count: 0 };
    if (report.overall_score !== null) { current.total += Number(report.overall_score); current.count += 1; }
    specializationMap.set(key, current);
  }
  const specializationStats = [...specializationMap.entries()].map(([name, value]) => ({ name, score: value.count ? Math.round(value.total / value.count) : 0 })).sort((a, b) => b.score - a.score);
  const recentStudents = students.slice(0, 8).map((student) => {
    const ownSessions = sessions.filter((session) => session.student_id === student.id);
    const latest = ownSessions.map((session) => reportByInterview.get(session.id)).filter((report): report is Report => Boolean(report)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    return { ...student, sessionCount: ownSessions.length, latestScore: latest?.overall_score ?? null };
  });
  const collegeName = collegeResult.data?.name ?? "College workspace";

  return <main className="min-h-screen bg-[#f6f7fb] md:flex">
    <aside className="w-full border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-64 md:border-b-0 md:border-r md:px-4">
      <Link href="/workspace/overview" className="mb-8 flex items-center gap-3 px-2"><div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={22}/></div><div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Placement intelligence</div></div></Link>
      <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Workspace</div>
      <nav className="space-y-1">{nav.map(([label, href, Icon], index) => <Link key={href} href={href} aria-current={index === 0 ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${index === 0 ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}><Icon size={18}/>{label}</Link>)}</nav>
      <div className="mt-10 rounded-2xl bg-slate-900 p-4 text-white"><div className="mb-2 flex items-center gap-2 text-xs font-semibold text-indigo-200"><ShieldCheck size={15}/> Authorized workspace</div><p className="text-sm font-semibold">{collegeName}</p><p className="mt-2 text-xs leading-5 text-slate-300">Institutional data is restricted by your signed-in college membership.</p></div>
      <div className="mt-6 border-t border-slate-100 px-2 pt-5"><p className="truncate text-sm font-semibold text-slate-800">{user.email}</p><p className="mt-1 text-xs capitalize text-slate-400">{membership.role.replaceAll("_", " ")}</p></div>
    </aside>
    <section className="min-w-0 flex-1 px-5 py-7 md:px-9 md:py-9">
      <header className="mb-8"><p className="text-sm font-medium text-slate-500">{collegeName}</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">Placement overview</h1><p className="mt-2 text-sm text-slate-500">Live interview activity and assessment data for your institution.</p></header>
      {(students.length >= 1000 || sessions.length >= 5000 || reports.length >= 5000) && <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">This initial dashboard view is capped at 1,000 students and 5,000 interview sessions/reports. Ask us to enable paginated analytics before your institution exceeds these volumes.</div>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total students" value={students.length} note="Student profiles in this college" icon={Users}/>
        <Metric label="Interviews completed" value={completed.length} note={`${completionRate}% of recorded sessions completed`} icon={CheckCircle2}/>
        <Metric label="Average assessment score" value={average === null ? "—" : `${average}/100`} note={`${scores.length} saved assessment reports`} icon={Activity}/>
        <Metric label="Pending / in progress" value={pending.length} note="Scheduled or currently active sessions" icon={Clock3}/>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><div><h2 className="font-bold text-slate-900">Average score by specialization</h2><p className="mt-1 text-sm text-slate-500">Based on saved assessment reports · out of 100</p></div>{specializationStats.length ? <div className="mt-7 space-y-5">{specializationStats.map(({ name, score }) => <div key={name}><div className="mb-2 flex justify-between gap-3 text-sm"><span className="font-medium text-slate-700">{name}</span><span className="font-semibold tabular-nums text-slate-900">{score}/100</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(0, Math.min(100, score))}%` }}/></div></div>)}</div> : <p className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Specialization insights will appear after students complete interviews and receive assessment reports.</p>}</section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="font-bold text-slate-900">Interview mix</h2><p className="mt-1 text-sm text-slate-500">Recorded sessions by interview type</p><div className="mt-7 space-y-5">{(["HR", "DOMAIN"] as const).map((type) => { const count = sessions.filter((session) => session.interview_type === type).length; const share = sessions.length ? Math.round((count / sessions.length) * 100) : 0; return <div key={type}><div className="mb-2 flex justify-between text-sm"><span className="font-medium text-slate-700">{type === "HR" ? "HR interviews" : "Domain interviews"}</span><span className="font-semibold text-slate-900">{count} · {share}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${share}%` }}/></div></div>; })}</div><p className="mt-6 text-xs text-slate-400">Only sessions stored in this college workspace are included.</p></section>
      </div>
      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5"><div><h2 className="font-bold text-slate-900">Recently added students</h2><p className="mt-1 text-sm text-slate-500">Student roster and latest assessment activity.</p></div><Link href="/workspace/students" className="text-sm font-semibold text-indigo-600">Student workspace <ArrowUpRight className="ml-1 inline" size={15}/></Link></div><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-6 py-3 font-semibold">Student</th><th className="px-4 py-3 font-semibold">Specialization</th><th className="px-4 py-3 font-semibold">Batch / year</th><th className="px-4 py-3 font-semibold">Sessions</th><th className="px-6 py-3 font-semibold">Latest score</th></tr></thead><tbody className="divide-y divide-slate-100">{recentStudents.map((student) => <tr key={student.id}><td className="px-6 py-4 font-semibold text-slate-800">{student.full_name}</td><td className="px-4 py-4 text-slate-500">{student.specialization || "Not specified"}</td><td className="px-4 py-4 text-slate-500">{student.admission_year ?? "—"}</td><td className="px-4 py-4 text-slate-500">{student.sessionCount}</td><td className="px-6 py-4 font-semibold text-slate-800">{student.latestScore === null ? "—" : `${Math.round(Number(student.latestScore))}/100`}</td></tr>)}</tbody></table></div>{recentStudents.length === 0 && <p className="px-6 py-8 text-sm text-slate-500">No students have been invited and activated yet.</p>}</section>
      <footer className="mt-8 text-center text-xs text-slate-400">INTERVIEWIQ · College-scoped placement workspace · Practice assessments are not hiring decisions.</footer>
    </section>
  </main>;
}
