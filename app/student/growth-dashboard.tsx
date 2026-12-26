"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Lightbulb, RefreshCw, TrendingUp, X } from "lucide-react";
import type { Growth, SkillGrowth, SkillStatus } from "@/lib/growth";
import { tipFor } from "@/lib/skill-tips";

type View = { id: string; label: string; growth: Growth };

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
        {series[0].pts.length > 0 && <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: HR_COLOR }} /> HR interview</span>}
        {series[1].pts.length > 0 && <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rotate-45" style={{ background: DOMAIN_COLOR }} /> Domain interview</span>}
        <span className="text-slate-400">Oldest to latest</span>
      </figcaption>
      {series.every((x) => x.pts.length > 0) && <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-center text-[11px] leading-5 text-slate-500">
        HR and Domain interviews ask different questions and are marked differently, so compare your scores only along one colour.
      </p>}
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
function SkillRow({ skill, onTips }: { skill: SkillGrowth; onTips: (s: SkillGrowth) => void }) {
  const cfg = STATUS[skill.status];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 md:grid-cols-[200px_minmax(0,1fr)_52px_172px_auto] md:gap-4">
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
      {tipFor(skill.id) && <button type="button" onClick={() => onTips(skill)} className={`order-5 col-span-2 inline-flex w-fit items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold md:col-span-1 ${skill.latest < 70 ? "bg-indigo-600 text-white hover:bg-indigo-700" : "border border-slate-300 text-slate-700 hover:bg-slate-50"}`}><Lightbulb size={13} /> {skill.latest < 70 ? "How to improve" : "Keep it strong"}</button>}
    </div>
  );
}

// The pop-up: what to do this week for one skill. Practical steps, one daily drill and how to tell it worked.
function TipsDialog({ skill, onClose, onPractise }: { skill: SkillGrowth; onClose: () => void; onPractise: () => void }) {
  const tip = tipFor(skill.id);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  if (!tip) return null;
  const weak = skill.latest < 60;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="tip-title" onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-indigo-700">{weak ? "Needs work" : skill.latest < 70 ? "Almost there" : "Already strong"} · your latest score {skill.latest}/100</p>
            <h3 id="tip-title" className="mt-1 text-lg font-bold text-slate-900">{skill.label}</h3>
          </div>
          <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-600">{tip.why}</p>
        <h4 className="mt-4 text-sm font-bold text-slate-900">{skill.latest < 70 ? "Do this" : "To keep it strong"}</h4>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-slate-700">{tip.steps.map((x) => <li key={x}>{x}</li>)}</ol>
        <div className="mt-4 rounded-xl bg-indigo-50 p-3 text-sm leading-6 text-indigo-950"><b>Daily drill, 10 minutes for 7 days:</b> {tip.drill}</div>
        <p className="mt-3 text-sm leading-6 text-slate-700"><b>You will know it is better when:</b> {tip.check}</p>
        <p className="mt-2 text-xs leading-5 text-slate-500">Then take another practice interview and see whether this bar moves past the dark notch.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={onPractise} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">Practise now</button>
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Close</button>
        </div>
      </div>
    </div>
  );
}

function SkillGroup({ title, note, skills, onTips }: { title: string; note: string; skills: SkillGrowth[]; onTips: (s: SkillGrowth) => void }) {
  if (skills.length === 0) return null;
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
      <div className="flex flex-wrap items-baseline gap-x-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <h4 className="text-sm font-bold text-slate-800">{title}</h4>
        <span className="text-[11px] text-slate-500">{note}</span>
      </div>
      <div className="divide-y divide-slate-100 px-3">{skills.map((s) => <SkillRow key={s.id} skill={s} onTips={onTips} />)}</div>
    </div>
  );
}

export default function GrowthDashboard() {
  const [all, setAll] = useState<Growth | null>(null);
  const [views, setViews] = useState<View[]>([]);
  const [viewId, setViewId] = useState<string | null>(null);
  const [tipSkill, setTipSkill] = useState<SkillGrowth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/student/growth", { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Your growth summary could not be loaded.");
      setAll(payload.growth as Growth);
      setViews((payload.views ?? []) as View[]);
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

  // one kind at a time: HR, all domains, or one domain
  const view = views.find((v) => v.id === viewId) ?? views[0] ?? null;
  const growth = all && all.counts.total === 0 ? all : view?.growth ?? null;
  const skills = growth ? [...growth.skills].sort((a, b) => STATUS[a.status].order - STATUS[b.status].order || a.latest - b.latest) : [];
  // Combined skills first (they are scored in both interviews), then HR, then Domain.
  const groups = {
    interview: skills.filter((s) => s.tag !== "On camera"),
    camera: skills.filter((s) => s.tag === "On camera"),
  };
  const kind = view?.id === "HR" ? "HR" : "Domain";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="growth-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="growth-heading" className="flex items-center gap-2 text-xl font-bold text-slate-900"><TrendingUp size={20} className="text-indigo-600" /> My growth</h2>
          <p className="mt-1 text-sm text-slate-500">Your scores over time, and which weak skills you have fixed.</p>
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

      {growth && growth.counts.total > 0 && views.length > 0 && (
        <div role="tablist" aria-label="Which interviews" className="mt-5 flex flex-wrap gap-2">
          {views.map((v) => <button key={v.id} type="button" role="tab" aria-selected={view?.id === v.id} onClick={() => setViewId(v.id)} className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${view?.id === v.id ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 text-slate-700 hover:border-indigo-300"}`}>{v.label} <span className={view?.id === v.id ? "text-indigo-100" : "text-slate-400"}>{v.growth.counts.total}</span></button>)}
        </div>
      )}

      {growth && growth.counts.total > 0 && (
        <>
          <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl bg-slate-50 p-3 sm:p-4"><div className="text-xs font-semibold text-slate-500">Assessed interviews</div><div className="mt-1 text-lg font-bold text-slate-900 sm:text-2xl">{growth.counts.total}</div><div className="mt-0.5 text-xs text-slate-500">{view?.label ?? ""}</div></div>
            <div className="rounded-xl bg-slate-50 p-3 sm:p-4"><div className="text-xs font-semibold text-slate-500">Score: first → latest</div><TrackChange growth={growth} /><div className="mt-1 text-[11px] text-slate-400">{view?.id.startsWith("d:") ? `${view.label} interviews only` : "This kind only"}</div></div>
            <div className="rounded-xl bg-slate-50 p-3 sm:p-4"><div className="text-xs font-semibold text-slate-500">Weak skills</div><div className="mt-1 text-lg font-bold text-slate-900 sm:text-2xl">{growth.fixedCount} fixed</div><div className="mt-0.5 text-xs text-slate-500">{growth.openCount} still open</div></div>
          </div>

          <Trend points={growth.interviews} />

          <details open className="mt-6 rounded-xl border border-slate-200 p-4">
            <summary className="cursor-pointer text-sm font-bold text-slate-900">Which skills are fixed, improving or still weak</summary>
            <p className="mt-1 text-xs text-slate-500">Bar = your latest score out of 100. The dark notch is your first score, so a notch behind the bar means you improved. The pink part of the track is below 60, which needs work.</p>
            <p className="mt-1 text-xs font-semibold text-indigo-700">Press “How to improve” on any skill for practical steps you can start today.</p>
            <SkillGroup title={`${view?.label ?? kind} interview skills`} note={kind === "HR" ? "how you come across" : "your subject and business thinking"} skills={groups.interview} onTips={setTipSkill} />
            <SkillGroup title="On camera" note="only from interviews where you used the camera" skills={groups.camera} onTips={setTipSkill} />
            <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
              <li><span className="font-semibold text-rose-700">Still weak</span> = below 60 in that many interviews. <span className="font-semibold text-amber-700">Weak</span> = below 60 so far.</li>
              <li><span className="font-semibold text-sky-700">Improving</span> = going up. <span className="font-semibold text-emerald-700">Fixed</span> = was weak, now 70 or more. <span className="font-semibold text-emerald-700">Strong</span> = 70 or more.</li>
            </ul>
          </details>
        </>
      )}
      {tipSkill && <TipsDialog skill={tipSkill} onClose={() => setTipSkill(null)} onPractise={() => { setTipSkill(null); window.dispatchEvent(new Event("interviewiq:go-practise")); }} />}
    </section>
  );
}
