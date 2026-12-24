import Link from "next/link";
import { redirect } from "next/navigation";
import { FileText, Camera, Activity,
  ArrowLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  ShieldCheck,
  TrendingUp,
  Users,
  Video, HeartPulse } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PRESENCE_LABELS } from "@/lib/interviews/presence";
import { MODE_LABELS } from "@/lib/interviews/modes";

export const dynamic = "force-dynamic";

type TypeScore = { interview_type: string; report_count: number; average_score: number | null };
type CompetencyScore = { interview_type: "HR" | "DOMAIN"; competency: string; assessment_count: number; average_score: number | null };
type GroupScore = { interview_type: string; specialization?: string; section?: string; batch_name?: string; report_count: number; average_score: number | null };
type TrendPoint = { month: string; report_count: number; average_score: number | null };
type AnalyticsRow = {
  student_count: number;
  session_count: number;
  completed_sessions: number;
  pending_sessions: number;
  report_count: number;
  average_score: number | null;
  interview_type_scores: TypeScore[];
  competency_scores: CompetencyScore[];
  specialization_scores: GroupScore[];
  section_scores: GroupScore[];
  batch_scores: GroupScore[];
  monthly_trend: TrendPoint[];
};

const NAV = [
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

const COMPETENCY_LABELS: Record<string, string> = {
  answer_relevance: "Answer relevance",
  communication_clarity: "Communication clarity",
  structured_thinking: "Structured thinking",
  examples_and_evidence: "Examples and evidence",
  self_awareness_and_growth: "Self-awareness and growth",
  interpersonal_and_teamwork: "Interpersonal and teamwork",
  leadership_and_problem_solving: "Leadership and problem-solving",
  career_motivation: "Career motivation",
};

function scoreValue(value: number | null) {
  return value === null || !Number.isFinite(Number(value))
    ? "—"
    : `${Math.round(Number(value))}/100`;
}

function monthLabel(value: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return value;
  return new Intl.DateTimeFormat("en-IN", { month: "short" }).format(
    new Date(Number(match[1]), Number(match[2]) - 1, 1)
  );
}

function Metric({
  label,
  value,
  note,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  note: string;
  icon: React.ElementType;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-500">{label}</span>
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon size={18} /></span>
      </div>
      <div className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{value}</div>
      <p className="mt-2 text-xs text-slate-500">{note}</p>
    </article>
  );
}

function ScoreBar({
  label,
  score,
  note,
}: {
  label: string;
  score: number | null;
  note: string;
}) {
  const numeric = score === null ? null : Math.max(0, Math.min(100, Number(score)));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        <span className="text-sm font-semibold tabular-nums text-slate-900">{scoreValue(numeric)} <span className="font-normal text-slate-400">· {note}</span></span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${label}: ${scoreValue(numeric)}`}>
        <div className="h-full rounded-full bg-indigo-500" style={{ width: `${numeric ?? 0}%` }} />
      </div>
    </div>
  );
}

function EmptyPanel({ children }: { children: string }) {
  return <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-500">{children}</p>;
}

function WorkspaceMessage({ title, message }: { title: string; message: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8">
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{message}</p>
        <Link href="/workspace/overview" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Return to placement overview</Link>
      </section>
    </main>
  );
}

export default async function PlacementAnalyticsPage() {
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
    return <WorkspaceMessage title="Analytics workspace unavailable" message="An active placement-team membership is required to view institutional analytics." />;
  }

  if (memberships.length > 1) {
    return <WorkspaceMessage title="Choose an institution" message="This account is linked to more than one college. Select an institution before viewing analytics, so college data is never combined accidentally." />;
  }

  const membership = memberships[0];
  const [collegeResult, analyticsResult, presenceResult] = await Promise.all([
    supabase.from("colleges").select("name").eq("id", membership.college_id).maybeSingle(),
    supabase.rpc("get_placement_analytics", { p_college_id: membership.college_id }),
    supabase.rpc("get_presence_analytics", { p_college_id: membership.college_id }),
  ]);
  const presence = presenceResult.data as { video_reports: number; average: number | null; phases: { start?: number; middle?: number; end?: number }; by_mode: Array<{ mode: string; count: number; average_score: number }>; dimensions: Array<{ dimension: string; average_score: number }>; by_section: Array<{ label: string; count: number; average_score: number }>; by_domain: Array<{ label: string; count: number; average_score: number }>; by_batch: Array<{ label: string; count: number; average_score: number }> } | null;

  if (collegeResult.error || analyticsResult.error) {
    console.error("Placement analytics query failed", {
      college: collegeResult.error,
      analytics: analyticsResult.error,
    });
    return <WorkspaceMessage title="Analytics could not be loaded" message="Please refresh. If the issue continues, ask your administrator to verify that the latest placement analytics migration and database permissions are available." />;
  }

  const analytics = ((analyticsResult.data ?? []) as AnalyticsRow[])[0];
  if (!analytics) {
    return <WorkspaceMessage title="No analytics summary is available" message="Your signed-in account does not currently have access to the requested college analytics." />;
  }

  const collegeName = collegeResult.data?.name ?? "College workspace";
  const competencies = [...(analytics.competency_scores ?? [])].sort(
    (a, b) => Number(a.average_score ?? 0) - Number(b.average_score ?? 0)
  );
  const competencyGroups = [
    { interviewType: "HR", label: "HR interview competencies", items: competencies.filter((item) => item.interview_type === "HR") },
    { interviewType: "DOMAIN", label: "Domain interview competencies", items: competencies.filter((item) => item.interview_type === "DOMAIN") },
  ].filter((group) => group.items.length > 0);
  const monthly = analytics.monthly_trend ?? [];
  const trendMax = Math.max(1, ...monthly.map((point) => Number(point.report_count ?? 0)));
  const hasReports = Number(analytics.report_count) > 0;

  return (
    <main className="min-h-screen bg-[#f6f7fb] md:flex">
      <aside className="w-full border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-64 md:border-b-0 md:border-r md:px-4">
        <Link href="/workspace/overview" className="mb-8 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={22} /></div>
          <div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Placement intelligence</div></div>
        </Link>
        <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Workspace</div>
        <nav className="space-y-1">
          {NAV.map(([label, href, Icon]) => {
            const active = href === "/workspace/analytics";
            return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${active ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}><Icon size={18} />{label}</Link>;
          })}
        </nav>
        <div className="mt-10 rounded-2xl bg-slate-900 p-4 text-white">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-indigo-200"><ShieldCheck size={15} /> Authorized analytics</div>
          <p className="text-sm font-semibold">{collegeName}</p>
          <p className="mt-2 text-xs leading-5 text-slate-300">Metrics reflect only records visible under your active college role and batch assignments.</p>
        </div>
        <div className="mt-6 border-t border-slate-100 px-2 pt-5">
          <p className="truncate text-sm font-semibold text-slate-800">{user.email}</p>
          <p className="mt-1 text-xs capitalize text-slate-400">{membership.role.replaceAll("_", " ")}</p>
        </div>
      </aside>

      <section className="min-w-0 flex-1 px-5 py-7 md:px-9 md:py-9">
        <header className="mb-8">
          <Link href="/workspace/overview" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-indigo-600"><ArrowLeft size={14} /> Placement overview</Link>
          <p className="mt-5 text-sm font-medium text-slate-500">{collegeName}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Analytics & reports</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Cohort-level practice indicators built from saved interview assessments. Results are descriptive, not hiring recommendations.</p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Students in scope" value={Number(analytics.student_count).toLocaleString("en-IN")} note="Visible under your current access" icon={Users} />
          <Metric label="Completed interviews" value={Number(analytics.completed_sessions).toLocaleString("en-IN")} note={`${Number(analytics.session_count).toLocaleString("en-IN")} total recorded sessions`} icon={CheckCircle2} />
          <Metric label="Saved assessment reports" value={Number(analytics.report_count).toLocaleString("en-IN")} note="HR and Domain averages are reported separately below" icon={TrendingUp} />
          <Metric label="Pending / in progress" value={Number(analytics.pending_sessions).toLocaleString("en-IN")} note="Scheduled or currently active sessions" icon={Video} />
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div><h2 className="font-bold text-slate-900">Competency indicators</h2><p className="mt-1 text-sm text-slate-500">Average rubric scores from saved assessments · out of 100</p></div>
            {hasReports && competencyGroups.length ? (
              <div className="mt-7 space-y-7">
                {competencyGroups.map((group) => (
                  <div key={group.interviewType}>
                    <h3 className="mb-4 text-sm font-semibold text-slate-800">{group.label}</h3>
                    <div className="space-y-5">
                      {group.items.map((item) => (
                        <ScoreBar key={item.competency} label={COMPETENCY_LABELS[item.competency] ?? item.competency.replaceAll("_", " ")} score={item.average_score} note={`${Number(item.assessment_count).toLocaleString("en-IN")} assessments`} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : <EmptyPanel>Competency indicators will appear after students complete assessed practice interviews.</EmptyPanel>}
            <p className="mt-5 text-xs leading-5 text-slate-400">Dimensions are averaged only when the corresponding rubric score is present. Missing evidence is not treated as a zero score.</p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div><h2 className="font-bold text-slate-900">Assessed interview types</h2><p className="mt-1 text-sm text-slate-500">Average score among interviews that have a saved assessment</p></div>
            {hasReports && analytics.interview_type_scores?.length ? (
              <div className="mt-7 space-y-5">
                {analytics.interview_type_scores.map((item) => (
                  <div key={item.interview_type}>
                    <div className="mb-2 flex items-center justify-between gap-3 text-sm"><span className="font-medium text-slate-700">{item.interview_type === "HR" ? "HR interviews" : "Domain interviews"}</span><span className="font-semibold text-slate-900">{scoreValue(item.average_score)}</span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(0, Math.min(100, Number(item.average_score ?? 0)))}%` }} /></div>
                    <p className="mt-2 text-xs text-slate-400">{Number(item.report_count).toLocaleString("en-IN")} assessed interviews</p>
                  </div>
                ))}
              </div>
            ) : <EmptyPanel>Interview-type comparisons will appear when assessed HR and Domain interviews are available.</EmptyPanel>}
          </section>
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-bold text-slate-900">Domain comparison by track</h2>
            <p className="mt-1 text-sm text-slate-500">Average saved score within each interview rubric; HR and Domain are not pooled.</p>
            {hasReports && analytics.specialization_scores?.length ? (
              <div className="mt-6 space-y-5">{analytics.specialization_scores.map((item) => (
                <ScoreBar key={`${item.interview_type}-${item.specialization}`} label={`${item.interview_type === "HR" ? "HR" : "Domain"} · ${item.specialization ?? "Not specified"}`} score={item.average_score} note={`${Number(item.report_count).toLocaleString("en-IN")} reports`} />
              ))}</div>
            ) : <EmptyPanel>Domain comparisons will appear after the first assessment reports are saved.</EmptyPanel>}
          </section>

          <section className="rounded-2xl border border-violet-200 bg-white p-6 shadow-sm xl:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">On-camera presence</h2>
                <p className="mt-1 text-sm text-slate-500">From every video interview, all three modes together. <Link href="/workspace/videos" className="font-semibold text-violet-700 hover:underline">Watch videos and read each report</Link></p>
              </div>
              {presence?.average != null && <div className="text-right"><span className="text-3xl font-bold text-violet-700">{presence.average}</span><span className="text-sm text-slate-500"> / 100</span><p className="text-xs text-slate-400">{presence.video_reports} video {presence.video_reports === 1 ? "interview" : "interviews"}</p></div>}
            </div>
            {presence && presence.video_reports > 0 && (
              <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">By interview mode</h3>
                  <ul className="mt-2 space-y-1.5">{presence.by_mode.map((r) => (
                    <li key={r.mode} className="flex items-baseline justify-between gap-3 text-sm"><Link href={`/workspace/videos?mode=${r.mode}`} className="text-slate-600 hover:text-violet-700 hover:underline">{MODE_LABELS[r.mode] ?? r.mode}</Link><span className="font-semibold text-slate-900">{r.average_score}<span className="text-xs font-normal text-slate-400">/100 · {r.count}</span></span></li>
                  ))}</ul>
                </div>
                {presence.phases?.start != null && (
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">How students hold up through an interview</h3>
                    <div className="mt-2 grid grid-cols-3 gap-2">{([["First third", presence.phases.start], ["Middle", presence.phases.middle], ["Last third", presence.phases.end]] as const).map(([label, value]) => (
                      <div key={label} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-bold text-slate-900">{value ?? "–"}</p></div>
                    ))}</div>
                  </div>
                )}
              </div>
            )}
            {presence && presence.video_reports > 0 ? (
              <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">Weakest presence skills first</h3>
                  <div className="mt-4 space-y-5">{presence.dimensions.map((d) => (
                    <ScoreBar key={d.dimension} label={PRESENCE_LABELS[d.dimension] ?? d.dimension} score={d.average_score} note="college average" />
                  ))}</div>
                </div>
                <div className="space-y-6">
                  {([["By section", presence.by_section], ["By domain", presence.by_domain], ["By batch", presence.by_batch]] as const).map(([title, rows]) => rows.length > 0 && (
                    <div key={title}>
                      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
                      <ul className="mt-2 space-y-1.5">{rows.map((r) => (
                        <li key={r.label} className="flex items-baseline justify-between gap-3 text-sm"><span className="text-slate-600">{r.label}</span><span className="font-semibold text-slate-900">{r.average_score}<span className="text-xs font-normal text-slate-400">/100 · {r.count}</span></span></li>
                      ))}</ul>
                    </div>
                  ))}
                </div>
              </div>
            ) : <EmptyPanel>No video interviews yet. Presence scores appear here once students practise with the camera on.</EmptyPanel>}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-bold text-slate-900">Section comparison by track</h2>
            <p className="mt-1 text-sm text-slate-500">Sections A, B and IB side by side. Students who enrolled before sections were collected show as “Not set”.</p>
            {hasReports && analytics.section_scores?.length ? (
              <div className="mt-6 space-y-5">{analytics.section_scores.map((item) => (
                <ScoreBar key={`${item.interview_type}-${item.section}`} label={`${item.interview_type === "HR" ? "HR" : "Domain"} · Section ${item.section ?? "Not set"}`} score={item.average_score} note={`${Number(item.report_count).toLocaleString("en-IN")} reports`} />
              ))}</div>
            ) : <EmptyPanel>Section comparisons will appear once students with a section complete assessed interviews.</EmptyPanel>}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-bold text-slate-900">Academic batch comparison by track</h2>
            <p className="mt-1 text-sm text-slate-500">Average saved score within each interview rubric; HR and Domain are not pooled.</p>
            {hasReports && analytics.batch_scores?.length ? (
              <div className="mt-6 space-y-5">{analytics.batch_scores.map((item) => (
                <ScoreBar key={`${item.interview_type}-${item.batch_name}`} label={`${item.interview_type === "HR" ? "HR" : "Domain"} · ${item.batch_name ?? "Unassigned"}`} score={item.average_score} note={`${Number(item.report_count).toLocaleString("en-IN")} reports`} />
              ))}</div>
            ) : <EmptyPanel>Batch comparisons will appear after batches are configured and assessed interviews are recorded.</EmptyPanel>}
          </section>
        </div>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Assessment activity · last 12 months</h2><p className="mt-1 text-sm text-slate-500">Number of saved reports per month. Months without assessments remain at zero.</p></div><div className="inline-flex items-center gap-2 text-xs text-slate-400"><TrendingUp size={14} /> Monthly activity</div></div>
          {monthly.length ? (
            <div className="mt-7 grid grid-cols-6 gap-3 md:grid-cols-12">
              {monthly.map((point) => {
                const count = Number(point.report_count ?? 0);
                const height = count > 0 ? Math.max(10, Math.round((count / trendMax) * 92)) : 3;
                return (
                  <div key={point.month} className="flex min-w-0 flex-col items-center gap-2" title={`${point.month}: ${count} assessments`}>
                    <span className="text-[10px] font-semibold tabular-nums text-slate-600">{count || ""}</span>
                    <div className="flex h-24 w-full items-end justify-center rounded-lg bg-slate-50 px-1"><div className="w-full max-w-6 rounded-t-md bg-indigo-500" style={{ height: `${height}%`, opacity: count > 0 ? 1 : 0.2 }} /></div>
                    <span className="text-[10px] text-slate-400">{monthLabel(point.month)}</span>
                  </div>
                );
              })}
            </div>
          ) : <EmptyPanel>Monthly assessment activity will appear after the first report is saved.</EmptyPanel>}
        </section>

        <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-5">
          <div><div className="flex items-center gap-2 font-semibold text-indigo-950"><BookOpen size={17} /> Build a development plan</div><p className="mt-1 max-w-2xl text-sm leading-6 text-indigo-900">Use these cohort indicators to guide practice planning. Individual student reports are available only through authorized student records and their access rules.</p></div>
          <Link href="/workspace/activity" className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">View interview activity</Link>
        </section>

        <footer className="mt-8 text-center text-xs leading-5 text-slate-400">INTERVIEWIQ · Aggregates respect college access · Practice assessments are developmental indicators, not automated hiring decisions.</footer>
      </section>
    </main>
  );
}
