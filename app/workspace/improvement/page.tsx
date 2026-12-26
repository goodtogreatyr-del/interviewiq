import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ClipboardList, Download, TrendingUp } from "lucide-react";
import SkillHeatmap from "@/components/skill-heatmap";
import { WorkspaceSidebar } from "@/components/workspace-shell";
import { createClient } from "@/lib/supabase/server";
import {
  aggregateByGroup,
  type GroupBy,
  type Track,
} from "@/lib/growth";
import { fingerprintOf, groupOfFor, latestPerStudent, loadCollegeReports, loadStudentInfo, weakByGroup } from "@/lib/improvement";
import GeneratePlanButton from "./generate-plan-button";
import PlanBoard, { type PlanGroup } from "./action-card";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ track?: string; by?: string }>;

type StoredPlan = {
  group_name: string;
  fingerprint: string;
  updated_at: string;
  plan: { summary?: string; actions?: { key: string; diagnosis: string; session: string; practice: string; faculty_profile: string }[] };
};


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

function href(track: string, by: string) {
  return `/workspace/improvement?track=${track}&by=${by}`;
}

export default async function ImprovementHubPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const track: Track = params.track === "hr" ? "HR" : "DOMAIN";
  const allowedBy: GroupBy[] = track === "HR" ? ["all", "section", "batch"] : ["domain", "industry", "section", "batch", "all"];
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

  const [collegeResult, loaded, plansResult, people] = await Promise.all([
    supabase.from("colleges").select("name").eq("id", collegeId).maybeSingle(),
    loadCollegeReports(supabase, collegeId),
    supabase.from("improvement_plans").select("group_name, fingerprint, updated_at, plan").eq("college_id", collegeId).eq("track", track).eq("group_by", by),
    loadStudentInfo(supabase, collegeId),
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
  const totalStudents = new Set(reports.filter((r) => r.track === track).map((r) => r.studentId)).size;
  const reportCount = reports.filter((r) => r.track === track).length;
  const groupTitle = by === "domain" ? "Domain" : by === "industry" ? "Industry" : by === "batch" ? "Batch" : by === "section" ? "Section" : "Group";

  // Biggest gaps across the whole college for this track.
  const overall = aggregateByGroup(reports, track, "all")[0];
  const topGaps = overall ? [...overall.skills].filter((s) => s.n > 0 && s.weakPct >= 30).sort((a, b) => b.weakPct - a.weakPct).slice(0, 3) : [];
  const actionGroups = groups.filter((g) => g.actions.length > 0);

  // the students behind each percentage, for the counts, the downloads and the email to faculty
  const weak = weakByGroup(reports, track, by);
  const trackParam = track === "HR" ? "hr" : "domain";
  const download = (group?: string, skill?: string) => `/api/workspace/weak-students?${new URLSearchParams({ track: trackParam, by, ...(group && { group }), ...(skill && { skill }) }).toString()}`;
  const planGroups: PlanGroup[] = actionGroups.map((group) => {
    const stored = storedPlans.get(group.name);
    const fresh = !!stored && stored.fingerprint === fingerprintOf(latestPerStudent(reports, track, groupOf, group.name));
    return {
      name: group.name,
      students: group.students,
      smallSample: group.smallSample,
      summary: fresh ? stored?.plan.summary ?? "" : "",
      items: group.actions.map((action) => {
        const ai = fresh ? stored?.plan.actions?.find((a) => a.key === action.key) : undefined;
        const w = weak.get(group.name)?.find((x) => x.key === action.key);
        return {
          key: action.key,
          weakCount: w?.weak.length ?? 0,
          scored: w?.scored ?? 0,
          students: (w?.weak ?? []).map((x) => { const p = people.get(x.studentId); return { name: p?.name || "Student", batch: p?.batch ?? "", section: p?.section ?? "", score: x.score }; }),
          download: download(group.name, action.key),
          skill: action.label,
          priority: action.priority,
          weakPct: action.weakPct,
          ai: !!ai,
          diagnosis: ai ? ai.diagnosis : action.action,
          session: ai?.session ?? "",
          practice: ai?.practice ?? "",
          faculty: ai?.faculty_profile ?? "",
        };
      }),
    };
  });

  return (
    <main className="min-h-screen bg-[#f6f7fb] md:flex">
      <WorkspaceSidebar active="/workspace/improvement" collegeName={collegeName} email={user.email} role={membership.role} />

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
                <p className="mt-1 text-sm text-slate-500">Each cell shows the share of students scoring below 60 in that skill, with the average score under it. Red means 50% or more, amber 30 to 49%. Scroll left and right to see every skill.</p>
              </div>
              <SkillHeatmap groups={groups} title={groupTitle} />
            </section>

            <section className="mt-6">
              <h2 className="flex items-center gap-2 font-bold text-slate-900"><ClipboardList size={18} className="text-indigo-600" /> Action plan for faculty</h2>
              <p className="mt-1 text-sm text-slate-500">Top two weak skills for each {groupTitle.toLowerCase()}, with a suggested session. Tap any skill to open its full plan and email it to a faculty member.</p>
              <a href={download()} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"><Download size={16} /> Download weak students for every skill ({track === "HR" ? "HR" : "Domain"}, by {groupTitle.toLowerCase()})</a>
              <p className="mt-1 text-xs text-slate-400">One Excel file: a summary of how many students are weak in each skill of each {groupTitle.toLowerCase()}, then their names, emails, batch, section and score.</p>
              {isLeader ? <GeneratePlanButton track={track} by={by} hasPlans={storedPlans.size > 0} /> : <p className="mt-2 text-xs text-slate-400">The admin or placement head can generate the AI plan.</p>}
              {actionGroups.length === 0 ? (
                <p className="mt-3 rounded-xl bg-white p-4 text-sm text-slate-500">No group has a skill that is weak for 30% or more of its students.</p>
              ) : (
                <PlanBoard college={collegeName} groupKind={groupTitle.toLowerCase()} groups={planGroups} />
              )}
            </section>
          </>
        )}

        <p className="mt-6 text-xs leading-5 text-slate-400">Each student is counted once per group, using their latest assessment. A skill is weak below 60. Scores are practice indicators, not hiring decisions. Records follow database row-level security for your college.</p>
      </section>
    </main>
  );
}
