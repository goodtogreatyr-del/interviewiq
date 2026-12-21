"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Sparkles, TrendingUp } from "lucide-react";
import type { Growth, SkillGrowth, SkillStatus } from "@/lib/growth";

const STATUS: Record<SkillStatus, { label: (s: SkillGrowth) => string; chip: string; bar: string; order: number }> = {
  repeated: { label: (s) => `Still weak: ${s.weakCount} of ${s.count} interviews`, chip: "bg-rose-50 text-rose-700", bar: "bg-rose-500", order: 0 },
  needs_work: { label: () => "Weak: needs practice", chip: "bg-amber-50 text-amber-700", bar: "bg-amber-500", order: 1 },
  improving: { label: (s) => `Improving ${s.first} → ${s.latest}`, chip: "bg-sky-50 text-sky-700", bar: "bg-sky-500", order: 2 },
  fixed: { label: (s) => `Fixed ✓ ${s.first} → ${s.latest}`, chip: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500", order: 3 },
  steady: { label: () => "Steady", chip: "bg-slate-100 text-slate-600", bar: "bg-slate-400", order: 4 },
  new_ok: { label: () => "Okay so far", chip: "bg-slate-100 text-slate-600", bar: "bg-slate-400", order: 5 },
  strength: { label: (s) => `Strong: ${s.latest}`, chip: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500", order: 6 },
};

const HR_COLOR = "#f59e0b";
const DOMAIN_COLOR = "#4f46e5";
const shortDate = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }); };

// Each dot is one interview: amber circle = HR, indigo diamond = Domain. The type and date are written under every dot.
function Trend({ points }: { points: Growth["interviews"] }) {
  const scored = points.filter((p) => p.overall !== null);
  if (scored.length < 2) return null;
  const w = 380;
  const h = 190;
  const padX = 34;
  const top = 22;
  const bottom = 48;
  const x = (i: number) => padX + (i * (w - padX * 2)) / (scored.length - 1);
  const y = (v: number) => top + (1 - v / 100) * (h - top - bottom);
  const path = scored.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.overall as number).toFixed(1)}`).join(" ");
  return (
    <figure className="mx-auto mt-5 max-w-xl">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Overall score for each interview, oldest to latest. Amber circles are HR interviews, indigo diamonds are Domain interviews." className="w-full">
        <line x1={8} x2={w - 8} y1={y(70)} y2={y(70)} stroke="#cbd5e1" strokeDasharray="4 4" />
        <text x={8} y={y(70) - 4} fontSize="10" fill="#94a3b8">70 = strong</text>
        <path d={path} fill="none" stroke="#cbd5e1" strokeWidth="2" />
        {scored.map((p, i) => {
          const cx = x(i);
          const cy = y(p.overall as number);
          const isHr = p.track === "HR";
          const color = isHr ? HR_COLOR : DOMAIN_COLOR;
          return (
            <g key={p.id}>
              {isHr
                ? <circle cx={cx} cy={cy} r="6" fill={color} stroke="white" strokeWidth="2" />
                : <rect x={cx - 5.5} y={cy - 5.5} width="11" height="11" fill={color} stroke="white" strokeWidth="2" transform={`rotate(45 ${cx} ${cy})`} />}
              <text x={cx} y={cy - 11} textAnchor="middle" fontSize="12" fontWeight="700" fill="#1e293b">{p.overall}</text>
              <text x={cx} y={h - 26} textAnchor="middle" fontSize="11" fontWeight="700" fill={color}>{isHr ? "HR" : "Domain"}</text>
              <text x={cx} y={h - 12} textAnchor="middle" fontSize="10" fill="#94a3b8">{shortDate(p.date)}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: HR_COLOR }} /> HR interview</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rotate-45" style={{ background: DOMAIN_COLOR }} /> Domain interview</span>
        <span className="text-slate-400">Oldest to latest</span>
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
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="growth-heading">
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
          <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl bg-slate-50 p-3 sm:p-4"><div className="text-xs font-semibold text-slate-500">Assessed interviews</div><div className="mt-1 text-lg font-bold text-slate-900 sm:text-2xl">{growth.counts.total}</div><div className="mt-0.5 text-xs text-slate-500">{growth.counts.hr} HR · {growth.counts.domain} Domain</div></div>
            <div className="rounded-xl bg-slate-50 p-3 sm:p-4"><div className="text-xs font-semibold text-slate-500">Overall score</div><div className="mt-1 text-lg font-bold text-slate-900 sm:text-2xl">{growth.counts.total > 1 && growth.firstOverall !== null ? `${growth.firstOverall} → ${growth.latestOverall}` : growth.latestOverall ?? "—"}</div><div className={`mt-0.5 text-xs font-semibold ${delta === null ? "text-slate-500" : delta >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{delta === null || growth.counts.total < 2 ? "Needs 2+ interviews" : `${delta >= 0 ? "+" : ""}${delta} since your first`}</div></div>
            <div className="rounded-xl bg-slate-50 p-3 sm:p-4"><div className="text-xs font-semibold text-slate-500">Weak skills</div><div className="mt-1 text-lg font-bold text-slate-900 sm:text-2xl">{growth.fixedCount} fixed</div><div className="mt-0.5 text-xs text-slate-500">{growth.openCount} still open</div></div>
          </div>

          <Trend points={growth.interviews} />

          <div className="mt-6">
            <h3 className="text-sm font-bold text-slate-900">Your skills: first interview vs latest</h3>
            <div className="mt-3 divide-y divide-slate-100">
              {skills.map((skill) => {
                const cfg = STATUS[skill.status];
                return (
                  <div key={skill.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 md:grid-cols-[210px_minmax(0,1fr)_200px] md:gap-4">
                    <div className="order-1"><div className="text-sm font-semibold text-slate-800">{skill.label}</div><div className="text-[11px] text-slate-500">{skill.tag} · {skill.count} {skill.count === 1 ? "interview" : "interviews"}</div></div>
                    <span className={`order-2 inline-flex w-fit justify-self-end rounded-full px-2.5 py-1 text-right text-xs font-semibold md:order-3 ${cfg.chip}`}>{cfg.label(skill)}</span>
                    <div className="relative order-3 col-span-2 h-3 rounded-full bg-slate-100 md:order-2 md:col-span-1" role="img" aria-label={`${skill.label}: first ${skill.first}, latest ${skill.latest} out of 100`}>
                      <div className="absolute inset-y-0 left-0 rounded-full bg-slate-300" style={{ width: `${skill.first}%` }} />
                      <div className={`absolute inset-y-0 left-0 rounded-full opacity-90 ${cfg.bar}`} style={{ width: `${skill.latest}%`, height: skill.count > 1 ? "50%" : "100%", top: skill.count > 1 ? "25%" : 0 }} />
                      <div className="absolute inset-y-[-3px] w-px bg-slate-400/70" style={{ left: "60%" }} aria-hidden="true" />
                    </div>
                  </div>
                );
              })}
            </div>
            <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
              <li><span className="font-semibold text-rose-700">Still weak</span> = this skill scored below 60 in that many of your interviews. It needs your attention.</li>
              <li><span className="font-semibold text-emerald-700">Fixed</span> = it was weak before and is now 70 or more. <span className="font-semibold text-sky-700">Improving</span> = going up.</li>
              <li><span className="font-semibold text-emerald-700">Strong</span> = 70 or more. Grey bar = first interview, coloured bar = latest, thin line = 60.</li>
            </ul>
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
