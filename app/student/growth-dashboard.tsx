"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Sparkles, TrendingUp } from "lucide-react";
import type { Growth, SkillGrowth, SkillStatus } from "@/lib/growth";

const STATUS: Record<SkillStatus, { label: (s: SkillGrowth) => string; chip: string; bar: string; order: number }> = {
  repeated: { label: (s) => `Repeated ${s.weakCount} of ${s.count}`, chip: "bg-rose-50 text-rose-700", bar: "bg-rose-500", order: 0 },
  needs_work: { label: () => "Needs work", chip: "bg-amber-50 text-amber-700", bar: "bg-amber-500", order: 1 },
  improving: { label: (s) => `Improving ${s.first}→${s.latest}`, chip: "bg-sky-50 text-sky-700", bar: "bg-sky-500", order: 2 },
  fixed: { label: (s) => `Fixed ${s.first}→${s.latest}`, chip: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500", order: 3 },
  steady: { label: () => "Steady", chip: "bg-slate-100 text-slate-600", bar: "bg-slate-400", order: 4 },
  new_ok: { label: () => "Okay so far", chip: "bg-slate-100 text-slate-600", bar: "bg-slate-400", order: 5 },
  strength: { label: (s) => `Strength ${s.latest}`, chip: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500", order: 6 },
};

function Trend({ points }: { points: Growth["interviews"] }) {
  const scored = points.filter((p) => p.overall !== null);
  if (scored.length < 2) return null;
  const w = 560;
  const h = 120;
  const pad = 18;
  const x = (i: number) => pad + (i * (w - pad * 2)) / (scored.length - 1);
  const y = (v: number) => h - pad - ((v / 100) * (h - pad * 2));
  const path = scored.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.overall as number).toFixed(1)}`).join(" ");
  return (
    <figure className="mt-5">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Overall score for each interview, oldest to latest" className="w-full">
        <line x1={pad} x2={w - pad} y1={y(70)} y2={y(70)} stroke="#cbd5e1" strokeDasharray="4 4" />
        <text x={w - pad} y={y(70) - 4} textAnchor="end" fontSize="10" fill="#94a3b8">70 = strong</text>
        <path d={path} fill="none" stroke="#6366f1" strokeWidth="2" />
        {scored.map((p, i) => (
          <g key={p.id}>
            <circle cx={x(i)} cy={y(p.overall as number)} r="5" fill={p.track === "HR" ? "#6366f1" : "#8b5cf6"} stroke="white" strokeWidth="2" />
            <text x={x(i)} y={y(p.overall as number) - 9} textAnchor="middle" fontSize="11" fontWeight="600" fill="#334155">{p.overall}</text>
          </g>
        ))}
      </svg>
      <figcaption className="mt-1 flex items-center gap-4 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-indigo-500" /> HR interview</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-violet-500" /> Domain interview</span>
        <span>Oldest to latest</span>
      </figcaption>
    </figure>
  );
}

export default function GrowthDashboard() {
  const [growth, setGrowth] = useState<Growth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/student/growth", { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Your growth summary could not be loaded.");
      setGrowth(payload.growth as Growth);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your growth summary could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("interviewiq:domain-report-saved", refresh);
    window.addEventListener("interviewiq:hr-report-saved", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("interviewiq:domain-report-saved", refresh);
      window.removeEventListener("interviewiq:hr-report-saved", refresh);
    };
  }, [load]);

  const skills = growth ? [...growth.skills].sort((a, b) => STATUS[a.status].order - STATUS[b.status].order || a.latest - b.latest) : [];
  const delta = growth && growth.firstOverall !== null && growth.latestOverall !== null ? growth.latestOverall - growth.firstOverall : null;

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" aria-labelledby="growth-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="growth-heading" className="flex items-center gap-2 text-xl font-bold text-slate-900"><TrendingUp size={20} className="text-indigo-600" /> My growth</h2>
          <p className="mt-1 text-sm text-slate-500">See which skills you have fixed, which are improving, and which keep repeating across your HR and Domain interviews.</p>
        </div>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {loading && !growth && !error && <p className="mt-4 text-sm text-slate-500">Loading your growth summary…</p>}

      {growth && growth.counts.total === 0 && (
        <div className="mt-5 rounded-xl bg-slate-50 p-5 text-sm leading-6 text-slate-600">
          <p className="font-semibold text-slate-800">Your growth picture starts with your first assessed interview.</p>
          <p className="mt-1">Complete an interview and generate its assessment. After two or more interviews you will see trends and which weak spots you have fixed.</p>
        </div>
      )}

      {growth && growth.counts.total > 0 && (
        <>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-semibold text-slate-500">Assessed interviews</div><div className="mt-1 text-2xl font-bold text-slate-900">{growth.counts.total}</div><div className="mt-0.5 text-xs text-slate-500">{growth.counts.hr} HR · {growth.counts.domain} Domain</div></div>
            <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-semibold text-slate-500">Overall score</div><div className="mt-1 text-2xl font-bold text-slate-900">{growth.counts.total > 1 && growth.firstOverall !== null ? `${growth.firstOverall} → ${growth.latestOverall}` : growth.latestOverall ?? "—"}</div><div className={`mt-0.5 text-xs font-semibold ${delta === null ? "text-slate-500" : delta >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{delta === null || growth.counts.total < 2 ? "Take another interview to see your trend" : `${delta >= 0 ? "+" : ""}${delta} since your first`}</div></div>
            <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs font-semibold text-slate-500">Weak spots</div><div className="mt-1 text-2xl font-bold text-slate-900">{growth.fixedCount} fixed</div><div className="mt-0.5 text-xs text-slate-500">{growth.openCount} still open</div></div>
          </div>

          <Trend points={growth.interviews} />

          <div className="mt-6">
            <h3 className="text-sm font-bold text-slate-900">Your skills: first interview vs latest</h3>
            <div className="mt-3 divide-y divide-slate-100">
              {skills.map((skill) => {
                const cfg = STATUS[skill.status];
                return (
                  <div key={skill.id} className="grid items-center gap-2 py-3 md:grid-cols-[210px_minmax(0,1fr)_150px] md:gap-4">
                    <div><div className="text-sm font-semibold text-slate-800">{skill.label}</div><div className="text-[11px] text-slate-400">{skill.tag} · {skill.count} {skill.count === 1 ? "interview" : "interviews"}</div></div>
                    <div className="relative h-3 rounded-full bg-slate-100" role="img" aria-label={`${skill.label}: first ${skill.first}, latest ${skill.latest} out of 100`}>
                      <div className="absolute inset-y-0 left-0 rounded-full bg-slate-300" style={{ width: `${skill.first}%` }} />
                      <div className={`absolute inset-y-0 left-0 rounded-full opacity-90 ${cfg.bar}`} style={{ width: `${skill.latest}%`, height: skill.count > 1 ? "50%" : "100%", top: skill.count > 1 ? "25%" : 0 }} />
                    </div>
                    <span className={`inline-flex w-fit justify-self-start rounded-full px-2.5 py-1 text-xs font-semibold md:justify-self-end ${cfg.chip}`}>{cfg.label(skill)}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-400">Grey bar = first interview. Coloured bar = latest. 60 or below is a weak spot; 70 or above is a strength. Skills use the scores from each assessment.</p>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-4"><h3 className="text-sm font-bold text-emerald-800">Your top strengths</h3>{growth.strengths.length ? <ul className="mt-2 space-y-1.5 text-sm text-slate-700">{growth.strengths.map((s) => <li key={s.id}>{s.label} <span className="text-xs text-slate-400">({s.latest})</span></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No skill is at 70 or above yet. Keep practising; strengths will show up here.</p>}</div>
            <div className="rounded-xl border border-rose-100 bg-rose-50/50 p-4"><h3 className="text-sm font-bold text-rose-800">Work on next</h3>{growth.workOn.length ? <ul className="mt-2 space-y-1.5 text-sm text-slate-700">{growth.workOn.map((s) => <li key={s.id}>{s.label} <span className="text-xs text-slate-400">({s.latest})</span></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">Nothing urgent. Every skill is at 70 or above.</p>}</div>
          </div>

          {growth.recommendations.length > 0 && <div className="mt-4 rounded-xl bg-indigo-50/60 p-4"><h3 className="flex items-center gap-2 text-sm font-bold text-indigo-800"><Sparkles size={15} /> From your latest assessment</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{growth.recommendations.map((r, i) => <li key={i}>{r}</li>)}</ul></div>}
        </>
      )}
    </section>
  );
}
