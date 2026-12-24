import { WorkspaceMessage, WorkspacePage } from "@/components/workspace-shell";
import SkillHeatmap from "@/components/skill-heatmap";
import { aggregateByGroup, type CollegeReport, type Track } from "@/lib/growth";
import { sectionName, sortSections } from "@/lib/dashboard";
import { MODE_LABELS } from "@/lib/interviews/modes";
import { loadCollegeReports } from "@/lib/improvement";
import { getWorkspace } from "@/lib/workspace";
import type { PresenceData } from "@/lib/interviews/presence";

export const dynamic = "force-dynamic";

const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const bar = (v: number) => (v >= 70 ? "bg-emerald-500" : v >= 60 ? "bg-amber-500" : "bg-rose-500");
const average = (list: number[]) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);

function Skills({ title, reports, track }: { title: string; reports: CollegeReport[]; track: Track }) {
  const all = aggregateByGroup(reports, track, "all")[0];
  const skills = (all?.skills ?? []).filter((s) => s.n > 0 && !s.key.startsWith("presence:")).sort((a, b) => a.avg - b.avg);
  return (
    <section className={card}>
      <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold text-slate-900">{title}</h2><p className="mt-1 text-sm text-slate-500">{all ? `${all.students} ${all.students === 1 ? "student" : "students"}, weakest skill first` : "No assessed interviews here yet"}</p></div>{all?.avgOverall != null && <p className="text-3xl font-bold text-slate-900">{all.avgOverall}<span className="text-sm font-medium text-slate-500"> avg</span></p>}</div>
      <ul className="mt-5 space-y-4">{skills.map((s) => <li key={s.key}><div className="flex justify-between gap-3 text-sm"><span className="text-slate-700">{s.label}</span><b className="text-slate-900">{s.avg}</b></div><div className="mt-1.5 h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${bar(s.avg)}`} style={{ width: `${s.avg}%` }} /></div></li>)}</ul>
    </section>
  );
}

export default async function SkillAnalysisPage({ searchParams }: { searchParams: Promise<{ batch?: string; section?: string }> }) {
  const access = await getWorkspace();
  if (!access.ok) return <WorkspaceMessage title={access.title} message={access.message} />;
  const { supabase, user, collegeId, collegeName, role } = access.workspace;
  const loaded = await loadCollegeReports(supabase, collegeId);
  if (loaded.error) return <WorkspaceMessage title="Skill analysis could not be loaded" message="Refresh the page. If it keeps happening, open Manage job search and check System health." />;

  const params = await searchParams;
  const batches = [...new Set(loaded.reports.map((r) => r.batch))].sort();
  const batch = batches.includes(params.batch ?? "") ? params.batch! : "";
  const inBatch = loaded.reports.filter((r) => !batch || r.batch === batch);
  const sections = sortSections(inBatch.map((r) => r.section));
  const section = sections.includes(params.section ?? "") ? params.section! : "";
  const reports = inBatch.filter((r) => !section || r.section === section);

  const domains = aggregateByGroup(reports, "DOMAIN", "domain");
  const filmed = reports.filter((r) => r.presence_overall != null && r.presence_scores);
  const camera = aggregateByGroup(filmed, "HR", "all")[0]?.skills ?? [];
  const cameraDomain = aggregateByGroup(filmed, "DOMAIN", "all")[0]?.skills ?? [];
  const seen = new Map<string, { label: string; sum: number; n: number }>();
  for (const s of [...camera, ...cameraDomain]) {
    if (!s.key.startsWith("presence:") || !s.n) continue;
    const at = seen.get(s.key) ?? { label: s.label.replace(" (on camera)", ""), sum: 0, n: 0 };
    at.sum += s.avg * s.n; at.n += s.n; seen.set(s.key, at);
  }
  const cameraSkills = [...seen.values()].map((v) => ({ label: v.label, avg: Math.round(v.sum / v.n) })).sort((a, b) => a.avg - b.avg);
  const phases = (["start", "middle", "end"] as const).map((k) => average(filmed.flatMap((r) => { const v = (r.presence_scores as PresenceData)._phases?.[k]; return typeof v === "number" ? [v] : []; })));
  const modes = [...new Set(filmed.map((r) => String((r.presence_scores as PresenceData)._mode ?? "frames")))].map((m) => ({ m, n: filmed.filter((r) => String((r.presence_scores as PresenceData)._mode ?? "frames") === m).length }));
  const months = new Map<string, { hr: number; domain: number }>();
  for (const r of [...reports].reverse()) {
    const key = new Date(r.created_at).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
    const at = months.get(key) ?? { hr: 0, domain: 0 };
    if (r.track === "HR") at.hr += 1; else at.domain += 1;
    months.set(key, at);
  }
  const busiest = Math.max(1, ...[...months.values()].map((m) => m.hr + m.domain));

  return (
    <WorkspacePage active="/workspace/analytics" collegeName={collegeName} email={user.email} role={role} title="Skill analysis" note="What students are good and weak at. Every number comes from assessed interviews, counting each student's latest one.">
      <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="text-xs font-semibold text-slate-600">Batch<select name="batch" defaultValue={batch} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">All batches</option>{batches.map((b) => <option key={b}>{b}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-600">Section<select name="section" defaultValue={section} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">All sections</option>{sections.map((s) => <option key={s} value={s}>{sectionName(s)}</option>)}</select></label>
        <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Show</button>
      </form>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Skills title="HR interviews" reports={reports} track="HR" />
        <Skills title="Domain interviews" reports={reports} track="DOMAIN" />
      </div>

      <section className={`${card} mt-6`}>
        <h2 className="font-bold text-slate-900">Domain by domain</h2>
        <p className="mb-4 mt-1 text-sm leading-6 text-slate-500">The domain a student was interviewed in. Each cell shows how many of them scored below 60, with the average under it.</p>
        {domains.length ? <div className="overflow-hidden rounded-xl border border-slate-200"><SkillHeatmap groups={domains} title="Domain" /></div> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No assessed Domain interviews here yet.</p>}
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className={card}>
          <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold text-slate-900">On camera</h2><p className="mt-1 text-sm text-slate-500">{filmed.length ? modes.map((x) => `${MODE_LABELS[x.m] ?? x.m}: ${x.n}`).join(" · ") : "No assessed video interviews here yet"}</p></div>{filmed.length > 0 && <p className="text-3xl font-bold text-slate-900">{average(filmed.map((r) => Number(r.presence_overall)))}<span className="text-sm font-medium text-slate-500"> avg</span></p>}</div>
          <ul className="mt-5 space-y-4">{cameraSkills.map((s) => <li key={s.label}><div className="flex justify-between gap-3 text-sm"><span className="text-slate-700">{s.label}</span><b className="text-slate-900">{s.avg}</b></div><div className="mt-1.5 h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${bar(s.avg)}`} style={{ width: `${s.avg}%` }} /></div></li>)}</ul>
          {phases.some((p) => p !== null) && <div className="mt-5 grid grid-cols-3 gap-2">{phases.map((p, i) => <div key={i} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-600">{["First third", "Middle", "Last third"][i]}</p><p className="text-xl font-bold text-slate-900">{p ?? "–"}</p></div>)}</div>}
        </section>
        <section className={card}>
          <h2 className="font-bold text-slate-900">Assessed interviews by month</h2>
          <ul className="mt-5 space-y-3">{[...months.entries()].slice(-12).map(([m, v]) => (
            <li key={m}><div className="flex justify-between text-sm"><span className="text-slate-700">{m}</span><span className="text-slate-600">HR {v.hr} · Domain {v.domain}</span></div><div className="mt-1.5 flex h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-l-full bg-amber-500" style={{ width: `${(v.hr / busiest) * 100}%` }} /><div className="h-2.5 rounded-r-full bg-indigo-500" style={{ width: `${(v.domain / busiest) * 100}%` }} /></div></li>
          ))}</ul>
          {!months.size && <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No assessed interviews here yet.</p>}
        </section>
      </div>
    </WorkspacePage>
  );
}
