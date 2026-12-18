import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, ArrowUpRight, BarChart3, BookOpen, CheckCircle2, Clock3, GraduationCap, ShieldCheck, Users, Video, TrendingUp} from "lucide-react";
import { createClient } from "@/lib/supabase/server";

type Summary = {
  student_count: number;
  session_count: number;
  completed_sessions: number;
  pending_sessions: number;
  hr_sessions: number;
  domain_sessions: number;
  report_count: number;
  average_score: number | null;
  specialization_scores: { name: string; interview_type: string; score: number; report_count: number }[];
};

type RecentStudent = {
  student_id: string;
  full_name: string;
  specialization: string | null;
  admission_year: number | null;
  batch_id: string | null;
  batch_name: string | null;
  created_at: string;
  session_count: number;
  latest_score: number | null;
};

const nav = [
  ["Overview", "/workspace/overview", BarChart3],
  ["Students", "/workspace/students", Users],
  ["Interview activity", "/workspace/activity", Video],
  ["Analytics & reports", "/workspace/analytics", Activity],
  ["Improvement hub", "/workspace/improvement", TrendingUp],
  ["Interview tracks", "/workspace/tracks", BookOpen],
] as const;

function Metric({ label, value, note, icon: Icon }: { label: string; value: string | number; note: string; icon: React.ElementType }) {
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">{label}</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon size={18}/></span></div><div className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{value}</div><p className="mt-2 text-xs text-slate-500">{note}</p></article>;
}

function EmptyWorkspace({ title, description }: { title: string; description: string }) {
  return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">{title}</h1><p className="mt-2 text-sm leading-6 text-slate-600">{description}</p><Link href="/login" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Return to login</Link></section></main>;
}

export default async function PlacementOverview() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: memberships, error: membershipError } = await supabase
    .from("college_memberships")
    .select("college_id, role")
    .eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head", "placement_staff"])
    .limit(2);

  if (membershipError || !memberships?.length) {
    return <EmptyWorkspace title="Placement workspace unavailable" description="An active placement-team membership is required to view institutional data. If you believe this is an error, contact your college administrator."/>;
  }

  if (memberships.length > 1) {
    return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><section className="max-w-lg rounded-2xl border border-amber-200 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">Choose an institution</h1><p className="mt-2 text-sm leading-6 text-slate-600">This account is linked to more than one college. An institution switcher is required before opening a dashboard, so institutional data is never combined accidentally.</p><Link href="/login" className="mt-5 inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Return to sign-in</Link></section></main>;
  }

  const membership = memberships[0];
  const [collegeResult, summaryResult, recentResult] = await Promise.all([
    supabase.from("colleges").select("name").eq("id", membership.college_id).maybeSingle(),
    supabase.rpc("get_placement_overview_summary", { p_college_id: membership.college_id }),
    supabase.rpc("get_placement_recent_students", { p_college_id: membership.college_id, p_limit: 8 }),
  ]);

  if (collegeResult.error || summaryResult.error || recentResult.error) {
    console.error("Placement dashboard query failed", {
      college: collegeResult.error,
      summary: summaryResult.error,
      recent: recentResult.error,
    });
    return <EmptyWorkspace title="Dashboard data could not be loaded" description="Please refresh. If the problem continues, ask your administrator to verify the latest database migrations and college permissions."/>;
  }

  const summary = ((summaryResult.data ?? []) as Summary[])[0];
  const recentStudents = (recentResult.data ?? []) as RecentStudent[];
  if (!summary) {
    return <EmptyWorkspace title="No placement summary is available" description="Your signed-in account does not currently have access to the requested college summary."/>;
  }

  const collegeName = collegeResult.data?.name ?? "College workspace";
  const completionRate = summary.session_count ? Math.round((summary.completed_sessions / summary.session_count) * 100) : 0;
  const interviewTypes = [
    { label: "HR interviews", count: Number(summary.hr_sessions) },
    { label: "Domain interviews", count: Number(summary.domain_sessions) },
  ];

  return <main className="min-h-screen bg-[#f6f7fb] md:flex">
    <aside className="w-full border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-64 md:border-b-0 md:border-r md:px-4">
      <Link href="/workspace/overview" className="mb-8 flex items-center gap-3 px-2"><div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={22}/></div><div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Placement intelligence</div></div></Link>
      <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Workspace</div>
      <nav className="space-y-1">{nav.map(([label, href, Icon], index) => <Link key={href} href={href} aria-current={index === 0 ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${index === 0 ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}><Icon size={18}/>{label}</Link>)}</nav>
      <div className="mt-10 rounded-2xl bg-slate-900 p-4 text-white"><div className="mb-2 flex items-center gap-2 text-xs font-semibold text-indigo-200"><ShieldCheck size={15}/> Authorized workspace</div><p className="text-sm font-semibold">{collegeName}</p><p className="mt-2 text-xs leading-5 text-slate-300">Placement staff analytics are limited to their explicitly assigned batches.</p></div>
      <div className="mt-6 border-t border-slate-100 px-2 pt-5"><p className="truncate text-sm font-semibold text-slate-800">{user.email}</p><p className="mt-1 text-xs capitalize text-slate-400">{membership.role.replaceAll("_", " ")}</p></div>
    </aside>
    <section className="min-w-0 flex-1 px-5 py-7 md:px-9 md:py-9">
      <header className="mb-8"><p className="text-sm font-medium text-slate-500">{collegeName}</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">Placement overview</h1><p className="mt-2 text-sm text-slate-500">Institutional practice activity and evidence-based assessment insights.</p></header>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total students" value={Number(summary.student_count).toLocaleString()} note="Authorized student profiles" icon={Users}/>
        <Metric label="Interviews completed" value={Number(summary.completed_sessions).toLocaleString()} note={`${completionRate}% of recorded sessions completed`} icon={CheckCircle2}/>
        <Metric label="Saved assessment reports" value={Number(summary.report_count).toLocaleString()} note="HR and Domain averages are shown separately in Analytics" icon={Activity}/>
        <Metric label="Pending / in progress" value={Number(summary.pending_sessions).toLocaleString()} note="Scheduled or currently active sessions" icon={Clock3}/>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><div><h2 className="font-bold text-slate-900">Specialization scores by track</h2><p className="mt-1 text-sm text-slate-500">HR and Domain averages are kept separate because their rubrics differ.</p></div>{summary.specialization_scores?.length ? <div className="mt-7 space-y-5">{summary.specialization_scores.map(({ name, interview_type, score, report_count }) => <div key={`${interview_type}-${name}`}><div className="mb-2 flex justify-between gap-3 text-sm"><span className="font-medium text-slate-700">{name} · {interview_type === "HR" ? "HR" : "Domain"}</span><span className="font-semibold tabular-nums text-slate-900">{Math.round(Number(score))}/100 <span className="font-normal text-slate-400">· {report_count} reports</span></span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(0, Math.min(100, Number(score)))}%` }}/></div></div>)}</div> : <p className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Specialization insights will appear after students complete interviews and receive assessment reports.</p>}</section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="font-bold text-slate-900">Interview mix</h2><p className="mt-1 text-sm text-slate-500">Recorded sessions by interview type</p><div className="mt-7 space-y-5">{interviewTypes.map(({ label, count }) => { const share = summary.session_count ? Math.round((count / Number(summary.session_count)) * 100) : 0; return <div key={label}><div className="mb-2 flex justify-between text-sm"><span className="font-medium text-slate-700">{label}</span><span className="font-semibold text-slate-900">{count.toLocaleString()} · {share}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${share}%` }}/></div></div>; })}</div><p className="mt-6 text-xs text-slate-400">{Number(summary.session_count).toLocaleString()} total sessions · includes all recorded statuses</p></section>
      </div>
      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5"><div><h2 className="font-bold text-slate-900">Recently added students</h2><p className="mt-1 text-sm text-slate-500">Student roster and latest completed assessment activity.</p></div><Link href="/workspace/students" className="text-sm font-semibold text-indigo-600">Open student directory <ArrowUpRight className="ml-1 inline" size={15}/></Link></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-6 py-3 font-semibold">Student</th><th className="px-4 py-3 font-semibold">Specialization</th><th className="px-4 py-3 font-semibold">Academic batch</th><th className="px-4 py-3 font-semibold">Sessions</th><th className="px-6 py-3 font-semibold">Latest score</th></tr></thead><tbody className="divide-y divide-slate-100">{recentStudents.map((student) => <tr key={student.student_id}><td className="px-6 py-4 font-semibold text-slate-800">{student.full_name}</td><td className="px-4 py-4 text-slate-500">{student.specialization || "Not specified"}</td><td className="px-4 py-4 text-slate-500">{student.batch_name || (student.admission_year ? `Admission ${student.admission_year}` : "Not assigned")}</td><td className="px-4 py-4 text-slate-500">{Number(student.session_count).toLocaleString()}</td><td className="px-6 py-4 font-semibold text-slate-800">{student.latest_score === null ? "—" : `${Math.round(Number(student.latest_score))}/100`}</td></tr>)}</tbody></table></div>{recentStudents.length === 0 && <p className="px-6 py-8 text-sm text-slate-500">No authorized student records are available in this workspace yet.</p>}</section>
      <footer className="mt-8 text-center text-xs text-slate-400">INTERVIEWIQ · College- and batch-scoped placement workspace · Practice assessments are not hiring decisions.</footer>
    </section>
  </main>;
}
