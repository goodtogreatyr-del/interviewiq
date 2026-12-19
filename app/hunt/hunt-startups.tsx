"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, ExternalLink, Loader2, Search, Sparkles } from "lucide-react";

export type Startup = {
  id: string; name: string; domain: string; website: string | null; sector: string | null; hq: string | null; india_angle: string;
  funding_round: string | null; funding_amount: string | null; funding_date: string | null; source_url: string; blurb: string | null;
  careers_url: string | null; jobs: Array<{ title: string; location: string; url: string }>; jobs_status: string; jobs_checked_at: string | null;
};

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function HuntStartups({ startups, isOwner, onFindContacts }: { startups: Startup[]; isOwner: boolean; onFindContacts: (domain: string) => void }) {
  const router = useRouter();
  const [angle, setAngle] = useState<"all" | "indian" | "foreign_entering_india">("all");
  const [jobsOnly, setJobsOnly] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<null | "discover" | "careers">(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const shown = useMemo(() => startups.filter((s) =>
    (angle === "all" || s.india_angle === angle) && (!jobsOnly || s.jobs_status === "found") &&
    (!q || `${s.name} ${s.sector} ${s.blurb}`.toLowerCase().includes(q.toLowerCase()))), [startups, angle, jobsOnly, q]);
  const pending = startups.filter((s) => s.jobs_status === "pending");

  async function discover() {
    setBusy("discover"); setErr(null);
    let added = 0;
    try {
      for (let i = 0; i < 9; i++) {
        setProgress(`Searching funding news… step ${i + 1} of 9 (${added} new so far)`);
        const res = await fetch("/api/hunt/startups/discover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sector: i }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) { setErr(d.error ?? "A search step failed. You can run it again."); continue; }
        added += d.added ?? 0;
      }
      setProgress(`Done. ${added} new startup(s) added.`);
    } finally { setBusy(null); router.refresh(); }
  }
  async function careers(ids: string[]) {
    setBusy("careers"); setErr(null);
    try {
      for (let i = 0; i < ids.length; i++) {
        setProgress(`Reading careers pages… ${i + 1} of ${ids.length}`);
        const res = await fetch("/api/hunt/startups/careers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: ids[i] }) });
        if (!res.ok) { const d = await res.json().catch(() => ({})); setErr(d.error ?? "A company could not be checked."); }
        if (i % 3 === 2) router.refresh();
      }
      setProgress("Careers pages checked.");
    } finally { setBusy(null); router.refresh(); }
  }

  return (
    <div className="mt-5 space-y-5">
      {isOwner && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="text-sm font-bold text-slate-900">Owner controls</div>
          <p className="mt-1 text-xs text-slate-500">Finds companies that raised money in the last 6 months (Indian startups, and foreign companies entering India), then reads each careers page for fresher roles. Every company shows the news link it came from.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => void discover()} disabled={busy !== null} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{busy === "discover" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Find new funded startups</button>
            <button onClick={() => void careers(pending.map((s) => s.id))} disabled={busy !== null || pending.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy === "careers" ? <Loader2 size={15} className="animate-spin" /> : <Building2 size={15} />} Check careers pages ({pending.length} waiting)</button>
          </div>
          {progress && <div className="mt-3 text-sm text-slate-600">{progress}</div>}
          {err && <div className="mt-2 text-sm text-red-600">{err}</div>}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            {([["all", "All"], ["indian", "Indian startups"], ["foreign_entering_india", "Foreign, entering India"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setAngle(k)} className={`rounded-full border px-3 py-1 ${angle === k ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 text-slate-600"}`}>{l}</button>))}
            <label className="flex items-center gap-1.5 px-2 text-slate-600"><input type="checkbox" checked={jobsOnly} onChange={(e) => setJobsOnly(e.target.checked)} /> Has fresher roles</label>
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search companies" className="w-48 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
        </div>
        {shown.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">{startups.length === 0 ? "No funded startups yet. The platform owner adds them with “Find new funded startups”." : "Nothing matches this filter."}</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((s) => (
              <li key={s.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><span className="text-base font-bold text-slate-900">{s.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.india_angle === "indian" ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-sky-700"}`}>{s.india_angle === "indian" ? "Indian" : "Entering India"}</span>
                      {s.sector && <span className="text-xs text-slate-400">{s.sector}</span>}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{[s.funding_round, s.funding_amount, fmt(s.funding_date)].filter(Boolean).join(" · ")}{s.hq ? ` · ${s.hq}` : ""}</div>
                    {s.blurb && <p className="mt-1.5 max-w-2xl text-sm text-slate-600">{s.blurb}</p>}
                    <div className="mt-1.5 flex flex-wrap gap-4 text-xs font-semibold">
                      <a href={s.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-500 hover:underline">Funding news <ExternalLink size={11} /></a>
                      {s.website && <a href={s.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-500 hover:underline">Website <ExternalLink size={11} /></a>}
                      {s.careers_url && <a href={s.careers_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-700 hover:underline">Careers page <ExternalLink size={11} /></a>}
                    </div>
                  </div>
                  <button onClick={() => onFindContacts(s.domain)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700"><Search size={13} /> Find founder & HR</button>
                </div>
                <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm">
                  {s.jobs_status === "found" ? (
                    <><div className="text-xs font-bold uppercase tracking-wide text-emerald-700">Fresher roles listed ({fmt(s.jobs_checked_at)})</div>
                      <ul className="mt-1.5 space-y-1">{s.jobs.map((j) => (<li key={j.url + j.title}><a href={j.url} target="_blank" rel="noreferrer" className="font-semibold text-slate-800 hover:underline">{j.title}</a>{j.location && <span className="text-slate-500"> · {j.location}</span>}</li>))}</ul></>
                  ) : s.jobs_status === "none_listed" ? (
                    <span className="text-slate-600">No fresher roles listed on their careers page. <b>Good moment to contact them about their manpower needs.</b></span>
                  ) : s.jobs_status === "not_found" ? (
                    <span className="text-slate-600">No careers page found online. <b>Contact them directly about hiring freshers.</b></span>
                  ) : (<span className="text-slate-400">Careers page not checked yet.</span>)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
