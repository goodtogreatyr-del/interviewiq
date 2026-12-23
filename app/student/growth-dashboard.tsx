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

// HR and Domain interviews use different question sets and rubrics, so their scores are not comparable with each
// other. Each track therefore gets its own line: progress is only ever read along one colour, never across them.
function Trend({ points }: { points: Growth["interviews"] }) {
  const scored = points.filter((p) => p.overall !== null);
  if (scored.length < 2) return null;
  const w = 380;
  const h = 196;
  const padX = 34;
  const top = 24;
  const bottom = 52;
  const x = (i: number) => (scored.length === 1 ? w / 2 : padX + (i * (w - padX * 2)) / (scored.length - 1));
  const y = (v: number) => top + (1 - v / 100) * (h - top - bottom);
  const series = (["HR", "DOMAIN"] as const).map((track) => ({
    track,
    color: track === "HR" ? HR_COLOR : DOMAIN_COLOR,
    pts: scored.map((p, i) => ({ p, i })).filter(({ p }) => p.track === track),
  }));

  return (
    <figure className="mx-auto mt-5 max-w-xl">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Score of each interview, oldest to latest. HR interviews are joined by an amber line and Domain interviews by an indigo line; the two are scored differently and are not compared with each other." className="w-full">
        <line x1={8} x2={w - 8} y1={y(70)} y2={y(70)} stroke="#cbd5e1" strokeDasharray="4 4" />
        <text x={8} y={y(70) - 4} fontSize="10" fill="#94a3b8">70 = strong</text>
        {series.map(({ track, color, pts }) => (
          <g key={track}>
            {pts.length > 1 && (
              <path d={pts.map(({ p, i }, k) => `${k === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.overall as number).toFixed(1)}`).join(" ")} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
            )}
            {pts.map(({ p, i }) => {
              const cx = x(i);
              const cy = y(p.overall as number);
              return (
                <g key={p.id}>
                  {track === "HR"
                    ? <circle cx={cx} cy={cy} r="6" fill={color} stroke="white" strokeWidth="2" />
                    : <rect x={cx - 5.5} y={cy - 5.5} width="11" height="11" fill={color} stroke="white" strokeWidth="2" transform={`rotate(45 ${cx} ${cy})`} />}
                  <text x={cx} y={cy - 11} textAnchor="middle" fontSize="12" fontWeight="700" fill="#1e293b">{p.overall}</text>
                  <text x={cx} y={h - 28} textAnchor="middle" fontSize="11" fontWeight="700" fill={color}>{track === "HR" ? "HR" : "Domain"}</text>
                  <text x={cx} y={h - 14} textAnchor="middle" fontSize="10" fill="#94a3b8">{shortDate(p.date)}</text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: HR_COLOR }} /> HR interview</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rotate-45" style={{ background: DOMAIN_COLOR }} /> Domain interview</span>
        <span className="text-slate-400">Oldest to latest</span>
      </figcaption>
      <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-center text-[11px] leading-5 text-slate-500">
        HR and Domain interviews ask different questions and are marked differently, so compare your scores only along one colour.
      </p>
    </figure>
  );
}

// Change is shown per track, because an HR score and a Domain score cannot be subtracted from each other.
function TrackChange({ growth }: { growth: Growth }) {
  const rows = (["HR", "DOMAIN"] as const)
    .map((t) => ({ t, label: t === "HR" ? "HR" : "Domain", color: t === "HR" ? HR_COLOR : DOMAIN_COLOR, ...growth.byTrack[t] }))
    .filter((r) => r.count > 0);
  if (rows.length === 0) return <div className="mt-1 text-lg font-bold text-slate-900 sm:text-2xl">—</div>;
  return (
    <div className="mt-1 space-y-1">
      {rows.map((r) => {
        const d = r.first !== null && r.latest !== null && r.count > 1 ? r.latest - r.first : null;
        return (
          <div key={r.t} className="flex items-baseline gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: r.color }}>{r.label}</span>
            <span className="text-base font-bold text-slate-900 sm:text-xl">{r.count > 1 ? `${r.first} → ${r.latest}` : r.latest ?? "—"}</span>
            <span className={`text-[11px] font-semibold ${d === null ? "text-slate-400" : d >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{d === null ? "1 interview" : `${d >= 0 ? "+" : ""}${d}`}</span>
          </div>
        );
      })}
    </div>
  );
}

// One skill. The bar is the latest score out of 100; the small notch is the score in the first interview,
// so improvement is read as "notch behind the bar end". A tinted 0-60 zone replaces the old unlabelled line.
function SkillRow({ skill }: { skill: SkillGrowth }) {
  const cfg = STATUS[skill.status];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 md:grid-cols-[200px_minmax(0,1fr)_52px_172px] md:gap-4">
      <div className="order-1">
        <div className="text-sm font-semibold text-slate-800">{skill.label}</div>
        <div className="text-[11px] text-slate-500">{skill.count} {skill.count === 1 ? "interview" : "interviews"}</div>
      </div>
      <span className={`order-2 inline-flex w-fit justify-self-end rounded-full px-2.5 py-1 text-xs font-semibold md:order-4 md:justify-self-start ${cfg.chip}`}>{cfg.label(skill)}</span>
      <div className="relative order-3 col-span-2 h-3.5 overflow-visible rounded-full bg-slate-100 md:order-2 md:col-span-1" role="img" aria-label={`${skill.label}: ${skill.count > 1 ? `first interview ${skill.first}, latest ` : ""}${skill.latest} out of 100. Below 60 needs work, 70 and above is strong.`}>
        <div className="absolute inset-y-0 left-0 rounded-l-full bg-rose-100/70" style={{ width: "60%" }} aria-hidden="true" />
        <div className={`absolute inset-y-0 left-0 rounded-full ${cfg.bar}`} style={{ width: `${Math.max(skill.latest, 2)}%` }} />
        {skill.count > 1 && (
          <span className="absolute top-1/2 h-5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-700 ring-2 ring-white" style={{ left: `${skill.first}%` }} title={`First interview: ${skill.first}`} />
        )}
      </div>
      <div className="order-4 hidden text-right text-sm font-bold text-slate-900 md:order-3 md:block">{skill.latest}</div>
    </div>
  );
}

function SkillGroup({ title, note, skills }: { title: string; note: string; skills: SkillGrowth[] }) {
  if (skills.length === 0) return null;
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
      <div className="flex flex-wrap items-baseline gap-x-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <h4 className="text-sm font-bold text-slate-800">{title}</h4>
        <span className="text-[11px] text-slate-500">{note}</span>
      </div>
      <div className="divide-y divide-slate-100 px-3">{skills.map((s) => <SkillRow key={s.id} skill={s} />)}</div>
    </div>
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
  // Combined skills first (they are scored in both interviews), then HR, then Domain.
  const groups = {
    both: skills.filter((s) => s.tag === "HR + Domain"),
    camera: skills.filter((s) => s.tag === "On camera"),
    hr: skills.filter((s) => s.tag === "HR"),
    domain: skills.filter((s) => s.tag === "Domain"),
  };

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
            <div className="rounded-xl bg-slate-50 p-3 sm:p-4"><div className="text-xs font-semibold text-slate-500">Score: first → latest</div><TrackChange growth={growth} /><div className="mt-1 text-[11px] text-slate-400">Each track counted on its own</div></div>
            <div className="rounded-xl bg-slate-50 p-3 sm:p-4"><div className="text-xs font-semibold text-slate-500">Weak skills</div><div className="mt-1 text-lg font-bold text-slate-900 sm:text-2xl">{growth.fixedCount} fixed</div><div className="mt-0.5 text-xs text-slate-500">{growth.openCount} still open</div></div>
          </div>

          <Trend points={growth.interviews} />

          <div className="mt-6">
            <h3 className="text-sm font-bold text-slate-900">Your skills, interview by interview</h3>
            <p className="mt-1 text-xs text-slate-500">Bar = your latest score out of 100. The dark notch is your first score, so a notch behind the bar means you improved. The pink part of the track is below 60, which needs work.</p>
            <SkillGroup title="Both interviews" note="scored in HR and Domain" skills={groups.both} />
            <SkillGroup title="HR interview" note="how you come across" skills={groups.hr} />
            <SkillGroup title="Domain interview" note="your subject and business thinking" skills={groups.domain} />
            <SkillGroup title="On camera" note="only from interviews where you used the camera" skills={groups.camera} />
            <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
              <li><span className="font-semibold text-rose-700">Still weak</span> = below 60 in that many interviews. <span className="font-semibold text-amber-700">Weak</span> = below 60 so far.</li>
              <li><span className="font-semibold text-sky-700">Improving</span> = going up. <span className="font-semibold text-emerald-700">Fixed</span> = was weak, now 70 or more. <span className="font-semibold text-emerald-700">Strong</span> = 70 or more.</li>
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
