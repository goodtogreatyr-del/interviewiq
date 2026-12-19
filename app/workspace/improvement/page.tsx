import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, ArrowLeft, BarChart3, BookOpen, ClipboardList, GraduationCap, ShieldCheck, TrendingUp, Users, Video } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import {
  aggregateByGroup,
  skillLabels,
  type GroupBy,
  type Track,
} from "@/lib/growth";
import { fingerprintOf, groupOfFor, latestPerStudent, loadCollegeReports } from "@/lib/improvement";
import GeneratePlanButton from "./generate-plan-button";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ track?: string; by?: string }>;

type StoredPlan = {
  group_name: string;
  fingerprint: string;
  updated_at: string;
  plan: { summary?: string; actions?: { key: string; diagnosis: string; session: string; practice: string; faculty_profile: string }[] };
};

const nav = [
  ["Overview", "/workspace/overview", BarChart3],
  ["Students", "/workspace/students", Users],
  ["Interview activity", "/workspace/activity", Video],
  ["Analytics & reports", "/workspace/analytics", Activity],
  ["Improvement hub", "/workspace/improvement", TrendingUp],
  ["Interview tracks", "/workspace/tracks", BookOpen],
] as const;

function AccessMessage({ title, message }: { title: string; message: string }) {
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

function cellClass(weakPct: number, n: number) {
  if (n === 0) return "bg-slate-50 text-slate-400";
  if (weakPct >= 50) return "bg-rose-100 text-rose-800";
  if (weakPct >= 30) return "bg-amber-100 text-amber-800";
  return "bg-emerald-50 text-emerald-800";
}

function href(track: string, by: string) {
  return `/workspace/improvement?track=${track}&by=${by}`;
}

export default async function ImprovementHubPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const track: Track = params.track === "hr" ? "HR" : "DOMAIN";
  const allowedBy: GroupBy[] = track === "HR" ? ["all", "batch"] : ["domain", "industry", "batch", "all"];
  const by: GroupBy = allowedBy.includes(params.by as GroupBy) ? (params.by as GroupBy) : allowedBy[0];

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
    return <AccessMessage title="Improvement hub unavailable" message="An active placement-team membership is required to view this page." />;
  }
  if (memberships.length > 1) {
    return <AccessMessage title="Choose an institution" message="This account is linked to more than one college. Select an institution first, so college data is never combined." />;
  }

  const membership = memberships[0];
  const collegeId = membership.college_id as string;

  const [collegeResult, loaded, plansResult] = await Promise.all([
    supabase.from("colleges").select("name").eq("id", collegeId).maybeSingle(),
    loadCollegeReports(supabase, collegeId),
    supabase.from("improvement_plans").select("group_name, fingerprint, updated_at, plan").eq("college_id", collegeId).eq("track", track).eq("group_by", by),
  ]);

  if (collegeResult.error || loaded.error) {
    console.error("Improvement hub query failed", { college: collegeResult.error, loaded: loaded.error });
    return <AccessMessage title="Improvement hub could not be loaded" message="Please refresh the page. If the issue continues, ask your administrator to verify the placement workspace permissions." />;
  }

  const collegeName = collegeResult.data?.name ?? "College workspace";
  const reports = loaded.reports;
  const isLeader = membership.role === "college_admin" || membership.role === "placement_head";
  const storedPlans = new Map(((plansResult.data ?? []) as StoredPlan[]).map((p) => [p.group_name, p]));
  const groupOf = groupOfFor(by);

  const groups = aggregateByGroup(reports, track, by);
  const skillKeys = Object.keys(skillLabels(track));
  const labels = skillLabels(track);
  const totalStudents = new Set(reports.filter((r) => r.track === track).map((r) => r.studentId)).size;
  const reportCount = reports.filter((r) => r.track === track).length;
  const groupTitle = by === "domain" ? "Domain" : by === "industry" ? "Industry" : by === "batch" ? "Batch" : "Group";

  // Biggest gaps across the whole college for this track.
  const overall = aggregateByGroup(reports, track, "all")[0];
  const topGaps = overall ? [...overall.skills].filter((s) => s.n > 0 && s.weakPct >= 30).sort((a, b) => b.weakPct - a.weakPct).slice(0, 3) : [];
  const actionGroups = groups.filter((g) => g.actions.length > 0);

  return (
    <main className="min-h-screen bg-[#f6f7fb] md:flex">
      <aside className="w-full border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-64 md:border-b-0 md:border-r md:px-4">
        <Link href="/workspace/overview" className="mb-8 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={22} /></div>
          <div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Placement intelligence</div></div>
        </Link>
        <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Workspace</div>
        <nav className="space-y-1">
          {nav.map(([label, link, Icon]) => {
            const active = link === "/workspace/improvement";
            return <Link key={link} href={link} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${active ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}><Icon size={18} />{label}</Link>;
          })}
        </nav>
        <div className="mt-10 rounded-2xl bg-slate-900 p-4 text-white">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-indigo-200"><ShieldCheck size={15} /> Authorized workspace</div>
          <p className="text-sm font-semibold">{collegeName}</p>
          <p className="mt-2 text-xs leading-5 text-slate-300">Records follow your active college role.</p>
        </div>
        <div className="mt-6 border-t border-slate-100 px-2 pt-5">
          <p className="truncate text-sm font-semibold text-slate-800">{user.email}</p>
          <p className="mt-1 text-xs capitalize text-slate-400">{membership.role.replaceAll("_", " ")}</p>
        </div>
      </aside>

      <section className="min-w-0 flex-1 px-5 py-7 md:px-9 md:py-9">
        <header className="mb-6">
          <Link href="/workspace/overview" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-indigo-600"><ArrowLeft size={14} /> Placement overview</Link>
          <p className="mt-5 text-sm font-medium text-slate-500">{collegeName}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Improvement hub</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">Where students are weak, by domain, industry and batch, with a clear action for each. Use it to decide which faculty should run which session.</p>
        </header>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold">
            <Link href={href("domain", "domain")} className={`rounded-lg px-4 py-2 ${track === "DOMAIN" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>Domain interviews</Link>
            <Link href={href("hr", "all")} className={`rounded-lg px-4 py-2 ${track === "HR" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>HR interviews</Link>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 text-sm">
            <span className="px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Group by</span>
            {allowedBy.map((option) => (
              <Link key={option} href={href(track === "HR" ? "hr" : "domain", option)} className={`rounded-lg border px-3 py-1.5 font-medium ${by === option ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{option === "all" ? "Whole college" : option[0].toUpperCase() + option.slice(1)}</Link>
            ))}
          </div>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-xs font-semibold text-slate-500">Assessments analysed</div><div className="mt-1 text-2xl font-bold text-slate-900">{reportCount}</div></div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-xs font-semibold text-slate-500">Students covered</div><div className="mt-1 text-2xl font-bold text-slate-900">{totalStudents}</div></div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-xs font-semibold text-slate-500">Average overall score</div><div className="mt-1 text-2xl font-bold text-slate-900">{overall?.avgOverall ?? "—"}</div></div>
        </div>

        {groups.length === 0 ? (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <p className="font-semibold text-slate-700">No assessed {track === "HR" ? "HR" : "Domain"} interviews yet</p>
            <p className="mt-1 text-sm text-slate-500">This page fills in as students complete interviews and generate their assessments.</p>
          </section>
        ) : (
          <>
            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
              <h2 className="flex items-center gap-2 font-bold text-slate-900"><TrendingUp size={18} className="text-indigo-600" /> Biggest gaps across the college</h2>
              {topGaps.length ? (
                <ul className="mt-3 grid gap-3 md:grid-cols-3">
                  {topGaps.map((gap) => (
                    <li key={gap.key} className="rounded-xl bg-rose-50 p-4"><p className="text-sm font-bold text-rose-800">{gap.label}</p><p className="mt-1 text-2xl font-bold text-rose-700">{gap.weakPct}%</p><p className="text-xs text-rose-700/80">of students scored below 60 · average {gap.avg}</p></li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-slate-500">No skill is weak for 30% or more of students. Well done.</p>}
            </section>

            <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-5 py-4 md:px-6">
                <h2 className="font-bold text-slate-900">Weak-spot heatmap by {groupTitle.toLowerCase()}</h2>
                <p className="mt-1 text-sm text-slate-500">Each cell shows the share of students scoring below 60 in that skill, with the average score under it. Red means 50% or more, amber 30 to 49%.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold md:px-6">{groupTitle}</th>
                      <th className="px-3 py-3 font-semibold">Students</th>
                      {skillKeys.map((key) => <th key={key} className="px-2 py-3 text-center font-semibold leading-4">{labels[key]}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groups.map((group) => (
                      <tr key={group.name}>
                        <td className="px-5 py-3 font-semibold text-slate-800 md:px-6">{group.name}{group.smallSample && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">small sample</span>}</td>
                        <td className="px-3 py-3 text-slate-600">{group.students}</td>
                        {group.skills.map((skill) => (
                          <td key={skill.key} className="px-1.5 py-2 text-center"><div className={`rounded-lg px-1 py-1.5 ${cellClass(skill.weakPct, skill.n)}`}><div className="text-sm font-bold">{skill.n ? `${skill.weakPct}%` : "—"}</div><div className="text-[10px] opacity-80">{skill.n ? `avg ${skill.avg}` : ""}</div></div></td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="mt-6">
              <h2 className="flex items-center gap-2 font-bold text-slate-900"><ClipboardList size={18} className="text-indigo-600" /> Action plan for faculty</h2>
              <p className="mt-1 text-sm text-slate-500">Top two weak skills for each {groupTitle.toLowerCase()}, with a suggested session. Assign a faculty member to each action.</p>
              {isLeader ? <GeneratePlanButton track={track} by={by} hasPlans={storedPlans.size > 0} /> : <p className="mt-2 text-xs text-slate-400">The admin or placement head can generate the AI plan.</p>}
              {actionGroups.length === 0 ? (
                <p className="mt-3 rounded-xl bg-white p-4 text-sm text-slate-500">No group has a skill that is weak for 30% or more of its students.</p>
              ) : (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {actionGroups.map((group) => (
                    <article key={group.name} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <div className="flex items-start justify-between gap-3"><h3 className="font-bold text-slate-900">{group.name}</h3><span className="text-xs text-slate-400">{group.students} {group.students === 1 ? "student" : "students"}{group.smallSample ? " · small sample" : ""}</span></div>
                      {(() => { const st = storedPlans.get(group.name); return st && st.fingerprint === fingerprintOf(latestPerStudent(reports, track, groupOf, group.name)) && st.plan.summary ? <p className="mt-2 text-sm italic text-slate-500">{st.plan.summary}</p> : null; })()}
                      <ul className="mt-3 space-y-3">
                        {group.actions.map((action) => {
                          const stored = storedPlans.get(group.name);
                          const fresh = stored && stored.fingerprint === fingerprintOf(latestPerStudent(reports, track, groupOf, group.name));
                          const ai = fresh ? stored.plan.actions?.find((a) => a.key === action.key) : undefined;
                          return (
                          <li key={action.key} className="rounded-xl bg-slate-50 p-3">
                            <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold text-slate-800">{action.label}</p><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${action.priority === "High" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>{action.priority} · {action.weakPct}% weak</span></div>
                            {ai ? (
                              <div className="mt-2 space-y-2 text-sm leading-6 text-slate-600">
                                <p><span className="font-semibold text-slate-800">What went wrong: </span>{ai.diagnosis}</p>
                                <p><span className="font-semibold text-slate-800">Session: </span>{ai.session}</p>
                                <p><span className="font-semibold text-slate-800">Student task: </span>{ai.practice}</p>
                                <p><span className="font-semibold text-slate-800">Best led by: </span>{ai.faculty_profile}</p>
                                <span className="inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700">AI plan from this group&apos;s interviews</span>
                              </div>
                            ) : (
                              <>
                                <p className="mt-1.5 text-sm leading-6 text-slate-600">{action.action}</p>
                                <span className="mt-2 inline-block rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">General suggestion</span>
                              </>
                            )}
                            <p className="mt-2 text-xs text-slate-400">Assign faculty: ____________</p>
                          </li>
                          );
                        })}
                      </ul>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        <p className="mt-6 text-xs leading-5 text-slate-400">Each student is counted once per group, using their latest assessment. A skill is weak below 60. Scores are practice indicators, not hiring decisions. Records follow database row-level security for your college.</p>
      </section>
    </main>
  );
}
