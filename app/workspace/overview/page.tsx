import Link from "next/link";
import { redirect } from "next/navigation";
import { FileText, Camera, Activity, ArrowUpRight, BarChart3, BookOpen, CheckCircle2, Clock3, GraduationCap, ShieldCheck, Users, Video, TrendingUp, HeartPulse } from "lucide-react";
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
  section: string | null;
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
  ["Student reports", "/workspace/reports", FileText],
  ["Video interviews", "/workspace/videos", Camera],
  ["Analytics & reports", "/workspace/analytics", Activity],
  ["Improvement hub", "/workspace/improvement", TrendingUp],
  ["Interview tracks", "/workspace/tracks", BookOpen],
  ["System health", "/workspace/health", HeartPulse],
] as const;

function Metric({ label, value, note, icon: Icon }: { label: string; value: string | number; note: string; icon: React.ElementType }) {
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">{label}</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon size={18}/></span></div><div className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{value}</div><p className="mt-2 text-xs text-slate-500">{note}</p></article>;
}

// Readiness bands used across the placement workspace: below 60 needs work, 60-69 is close, 70+ is interview-ready.
const BANDS = [
  { from: 70, label: "Ready", bar: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  { from: 60, label: "Getting there", bar: "bg-amber-500", chip: "bg-amber-50 text-amber-700", dot: "bg-amber-500" },
  { from: 0, label: "Needs work", bar: "bg-rose-500", chip: "bg-rose-50 text-rose-700", dot: "bg-rose-500" },
];
const band = (score: number) => BANDS.find((b) => score >= b.from) ?? BANDS[2];

function TrackBar({ label, score, reports }: { label: string; score: number | null; reports: number }) {
  if (score === null) {
    return <div><div className="flex items-baseline justify-between text-[11px] text-slate-400"><span className="font-semibold uppercase tracking-wide">{label}</span><span>No reports yet</span></div><div className="mt-1 h-2 rounded-full bg-slate-100" /></div>;
  }
  const b = band(score);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span className="font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <span className="tabular-nums text-slate-500"><b className="text-sm font-bold text-slate-900">{score}</b>/100 · {reports} {reports === 1 ? "report" : "reports"}{reports === 1 ? " (thin evidence)" : ""}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${b.bar}`} style={{ width: `${Math.max(2, Math.min(100, score))}%` }} /></div>
    </div>
  );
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
  // Pivot the real assessment averages into one row per specialization: HR and Domain side by side.
  // Weakest first, so the placement team sees where to put faculty time.
  const rows = new Map<string, { name: string; hr: number | null; hrN: number; dom: number | null; domN: number }>();
  for (const sp of summary.specialization_scores ?? []) {
    const row = rows.get(sp.name) ?? { name: sp.name, hr: null, hrN: 0, dom: null, domN: 0 };
    const score = Math.round(Number(sp.score));
    if (sp.interview_type === "HR") { row.hr = score; row.hrN = Number(sp.report_count); }
    else { row.dom = score; row.domN = Number(sp.report_count); }
    rows.set(sp.name, row);
  }
  const specs = [...rows.values()]
    .map((r) => { const vals = [r.hr, r.dom].filter((v): v is number => v !== null); return { ...r, weakest: vals.length ? Math.min(...vals) : 999, reports: r.hrN + r.domN }; })
    .sort((a, b) => a.weakest - b.weakest);
  const counted = specs.filter((s) => s.weakest !== 999);
  const needWork = counted.filter((s) => s.weakest < 60).length;
  const ready = counted.filter((s) => s.weakest >= 70).length;
  const totalReports = Number(summary.report_count);

  const hrSessions = Number(summary.hr_sessions);
  const domainSessions = Number(summary.domain_sessions);
  const sessionTotal = Number(summary.session_count);
  const hrShare = sessionTotal ? Math.round((hrSessions / sessionTotal) * 100) : 0;
  const domainShare = sessionTotal ? Math.round((domainSessions / sessionTotal) * 100) : 0;
  const reportCoverage = Number(summary.completed_sessions) ? Math.round((totalReports / Number(summary.completed_sessions)) * 100) : 0;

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
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.25fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-900">Interview readiness by specialization</h2>
              <p className="mt-1 text-sm text-slate-500">Average of real assessment reports. Weakest specialization first, so coaching time goes where it is needed.</p>
            </div>
            <Link href="/workspace/improvement" className="shrink-0 text-sm font-semibold text-indigo-600">Plan coaching <ArrowUpRight className="ml-1 inline" size={15}/></Link>
          </div>

          {counted.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-rose-50 px-3 py-1 text-rose-700">{needWork} need work (below 60)</span>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-700">{ready} interview-ready (70+)</span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">{counted.length} specializations · {totalReports} reports</span>
            </div>
          )}

          {specs.length ? (
            <div className="mt-5 divide-y divide-slate-100">
              {specs.map((row) => {
                const b = row.weakest === 999 ? null : band(row.weakest);
                return (
                  <div key={row.name} className="grid gap-3 py-4 md:grid-cols-[180px_minmax(0,1fr)] md:gap-5">
                    <div>
                      <div className="flex items-center gap-2">
                        {b && <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${b.dot}`} aria-hidden="true" />}
                        <span className="text-sm font-semibold text-slate-800">{row.name}</span>
                      </div>
                      {b && <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${b.chip}`}>{b.label}</span>}
                    </div>
                    <div className="space-y-2.5">
                      <TrackBar label="HR" score={row.hr} reports={row.hrN} />
                      <TrackBar label="Domain" score={row.dom} reports={row.domN} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : <p className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Readiness appears once students complete interviews and their assessment reports are saved.</p>}

          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
            <span className="font-semibold text-slate-700">How to read this:</span> every number is the average score of saved assessment reports from real interviews in this college. HR and Domain are kept apart because their rubrics differ. A specialization with one report is an early signal, not a trend.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="font-bold text-slate-900">Practice activity</h2>
          <p className="mt-1 text-sm text-slate-500">Where the {sessionTotal.toLocaleString()} recorded sessions stand.</p>

          <div className="mt-5">
            <div className="flex items-baseline justify-between text-sm"><span className="font-medium text-slate-700">Completed</span><span className="font-semibold text-slate-900">{Number(summary.completed_sessions).toLocaleString()} <span className="font-normal text-slate-400">of {sessionTotal.toLocaleString()} · {completionRate}%</span></span></div>
            <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-emerald-500" style={{ width: `${completionRate}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-slate-400">{Number(summary.pending_sessions).toLocaleString()} still scheduled or in progress</p>
          </div>

          <div className="mt-6">
            <div className="text-sm font-medium text-slate-700">HR vs Domain practice</div>
            <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-amber-500" style={{ width: `${hrShare}%` }} title={`HR ${hrSessions}`} />
              <div className="h-full bg-indigo-500" style={{ width: `${domainShare}%` }} title={`Domain ${domainSessions}`} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> HR {hrSessions.toLocaleString()} · {hrShare}%</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-indigo-500" /> Domain {domainSessions.toLocaleString()} · {domainShare}%</span>
            </div>
            {sessionTotal > 0 && Math.abs(hrShare - domainShare) >= 25 && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">Practice is tilted towards {hrShare > domainShare ? "HR" : "Domain"} interviews. Nudge students towards the other track for a balanced picture.</p>
            )}
          </div>

          <div className="mt-6 rounded-xl bg-slate-50 p-4">
            <div className="flex items-baseline justify-between text-sm"><span className="font-medium text-slate-700">Assessed after completion</span><span className="font-semibold text-slate-900">{reportCoverage}%</span></div>
            <p className="mt-1 text-xs leading-5 text-slate-500">{totalReports.toLocaleString()} saved reports out of {Number(summary.completed_sessions).toLocaleString()} completed interviews. Only assessed interviews feed the readiness scores on the left.</p>
          </div>
        </section>
      </div>
      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5"><div><h2 className="font-bold text-slate-900">Recently added students</h2><p className="mt-1 text-sm text-slate-500">Student roster and latest completed assessment activity.</p></div><Link href="/workspace/students" className="text-sm font-semibold text-indigo-600">Open student directory <ArrowUpRight className="ml-1 inline" size={15}/></Link></div><div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-6 py-3 font-semibold">Student</th><th className="px-4 py-3 font-semibold">Domain</th><th className="px-4 py-3 font-semibold">Section</th><th className="px-4 py-3 font-semibold">Academic batch</th><th className="px-4 py-3 font-semibold">Sessions</th><th className="px-6 py-3 font-semibold">Latest score</th></tr></thead><tbody className="divide-y divide-slate-100">{recentStudents.map((student) => <tr key={student.student_id}><td className="px-6 py-4 font-semibold text-slate-800">{student.full_name}</td><td className="px-4 py-4 text-slate-500">{student.specialization || "Not specified"}</td><td className="px-4 py-4">{student.section ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{student.section}</span> : <span className="text-slate-400">—</span>}</td><td className="px-4 py-4 text-slate-500">{student.batch_name || (student.admission_year ? `Admission ${student.admission_year}` : "Not assigned")}</td><td className="px-4 py-4 text-slate-500">{Number(student.session_count).toLocaleString()}</td><td className="px-6 py-4 font-semibold text-slate-800">{student.latest_score === null ? "—" : `${Math.round(Number(student.latest_score))}/100`}</td></tr>)}</tbody></table></div>{recentStudents.length === 0 && <p className="px-6 py-8 text-sm text-slate-500">No authorized student records are available in this workspace yet.</p>}</section>
      <footer className="mt-8 text-center text-xs text-slate-400">INTERVIEWIQ · College- and batch-scoped placement workspace · Practice assessments are not hiring decisions.</footer>
    </section>
  </main>;
}
