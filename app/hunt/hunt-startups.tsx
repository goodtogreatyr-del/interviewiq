"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, Building2, ExternalLink, Flame, Loader2, Search, Sparkles } from "lucide-react";
import type { HuntPost } from "./hunt-posts";
import { KIND_LABEL, KIND_RANK, roleKind, type RoleKind } from "@/lib/hunt/roles";

export type Startup = {
  id: string; name: string; domain: string; website: string | null; sector: string | null; hq: string | null; india_angle: string;
  funding_round: string | null; funding_amount: string | null; funding_date: string | null; source_url: string; blurb: string | null;
  careers_url: string | null; jobs: Array<{ title: string; location: string; url: string }>; jobs_status: string; jobs_checked_at: string | null;
  signal: string; signal_note: string | null; created_at: string;
};
export type Hirer = { name: string; count: number; mgmt: number; tech: number; titles: string[]; cities: string[]; portals: string[]; link: string };

const SIGNAL_LABEL: Record<string, string> = { funding: "Funding", india_office: "New India office / GCC", bulk_hiring: "Bulk hiring", campus_drive: "Campus / fresher drive" };
const STEPS: Array<{ label: string; body: Record<string, unknown> }> = [
  ...Array.from({ length: 9 }, (_, i) => ({ label: "funding news", body: { sector: i } })),
  ...(["india_office", "bulk_hiring", "campus_drive"] as const).flatMap((sig) => [0, 1].map((f) => ({ label: SIGNAL_LABEL[sig].toLowerCase(), body: { signal: sig, focus: f } }))),
];
const norm = (n: string) => n.toLowerCase().replace(/\(.*?\)/g, " ").replace(/\b(pvt|private|ltd|limited|inc|llp|technologies|technology|labs|solutions|india)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

function KindTag({ kind }: { kind: RoleKind }) {
  const cls = kind === "mgmt" ? "bg-emerald-50 text-emerald-700" : kind === "tech" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700";
  return <span className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${cls}`}>{KIND_LABEL[kind]}</span>;
}

export default function HuntStartups({ startups, posts, hirers, isOwner, onFindContacts, onFindHr }: { startups: Startup[]; posts: HuntPost[]; hirers: Hirer[]; isOwner: boolean; onFindContacts: (domain: string) => void; onFindHr: (company: string) => void }) {
  const router = useRouter();
  const [angle, setAngle] = useState<"all" | "indian" | "foreign_entering_india">("all");
  const [kind, setKind] = useState<"all" | "hot" | "funding" | "india_office" | "bulk_hiring" | "campus_drive" | "hirers">("all");
  const [minOpenings, setMinOpenings] = useState(2);
  const [sort, setSort] = useState<"mgmt" | "new">("mgmt");
  const [jobsOnly, setJobsOnly] = useState(false);
  const [q, setQ] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<null | "discover" | "careers">(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // A company is "hot" when it is also in a LinkedIn hiring post or has fresher openings on the job boards.
  const hot = useMemo(() => {
    const postText = posts.map((p) => `${p.author_name ?? ""} ${p.author_headline ?? ""} ${p.body ?? ""}`.toLowerCase());
    const hirerNames = hirers.map((h) => ({ n: norm(h.name), count: h.count }));
    const out = new Map<string, string[]>();
    for (const s of startups) {
      const n = norm(s.name);
      if (n.length < 4) continue;
      const why: string[] = [];
      if (postText.some((t) => t.includes(n))) why.push("LinkedIn hiring post");
      const h = hirerNames.find((x) => x.n === n || (x.n.length >= 4 && (x.n.includes(n) || n.includes(x.n))));
      if (h) why.push(`${h.count} fresher opening${h.count === 1 ? "" : "s"} on job boards`);
      if (why.length) out.set(s.id, why);
    }
    return out;
  }, [startups, posts, hirers]);

  // 0 = has management roles, 1 = no role info yet, 2 = only tech/other roles listed
  const startupRank = (s: Startup) => {
    if (s.jobs_status !== "found" || s.jobs.length === 0) return 1;
    const kinds = s.jobs.map((j) => roleKind(j.title));
    return kinds.includes("mgmt") ? 0 : kinds.includes("other") ? 1 : 2;
  };
  const shown = useMemo(() => startups.filter((s) =>
    (kind === "all" || (kind === "hot" ? hot.has(s.id) : s.signal === kind)) &&
    (angle === "all" || s.india_angle === angle) && (!jobsOnly || s.jobs_status === "found") &&
    (!q || `${s.name} ${s.sector} ${s.blurb} ${s.signal_note}`.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => (sort === "mgmt" ? startupRank(a) - startupRank(b) : 0) || Number(hot.has(b.id)) - Number(hot.has(a.id))), [startups, angle, jobsOnly, q, kind, hot, sort]);
  const shownHirers = useMemo(() => hirers.filter((h) => h.count >= minOpenings && (!q || h.name.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => (sort === "mgmt" ? b.mgmt - a.mgmt || a.tech - b.tech : 0) || b.count - a.count), [hirers, minOpenings, q, sort]);
  const showHirers = kind === "all" || kind === "hirers";
  const showStartups = (kind as string) !== "hirers";
  const lastAdded = useMemo(() => startups.reduce<string | null>((m, s) => (!m || s.created_at > m ? s.created_at : m), null), [startups]);
  const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const pending = startups.filter((s) => s.jobs_status === "pending");

  async function discover() {
    setConfirming(false); setBusy("discover"); setErr(null);
    let added = 0;
    try {
      for (let i = 0; i < STEPS.length; i++) {
        setProgress(`Searching ${STEPS[i].label}… step ${i + 1} of ${STEPS.length} (${added} new so far)`);
        const res = await fetch("/api/hunt/startups/discover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(STEPS[i].body) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) { setErr(d.error ?? "A search step failed. You can run it again."); continue; }
        added += d.added ?? 0;
      }
      setProgress(`Done. ${added} new compan${added === 1 ? "y" : "ies"} added.`);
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
          <p className="mt-1 text-xs text-slate-500">Finds companies from the last 6 months that raised money, opened a new India office or GCC, announced bulk hiring, or announced a campus or fresher drive, then reads each careers page for fresher roles. Every company shows the news link it came from. Companies that also appear in a LinkedIn hiring post or have fresher openings on the job boards are marked Hot.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => (startups.length > 0 ? setConfirming(true) : void discover())} disabled={busy !== null} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{busy === "discover" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Find new companies</button>
            <button onClick={() => void careers(pending.map((s) => s.id))} disabled={busy !== null || pending.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50">{busy === "careers" ? <Loader2 size={15} className="animate-spin" /> : <Building2 size={15} />} Check careers pages ({pending.length} waiting)</button>
          </div>
          {startups.length > 0 && <div className="mt-3 text-xs text-slate-500">{startups.length} companies saved below{lastAdded ? `, last added ${when(lastAdded)}` : ""}. Nothing is searched again unless you press “Find new companies” and confirm.</div>}
          {confirming && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <div className="font-bold">You already have {startups.length} companies saved{lastAdded ? ` (last added ${when(lastAdded)})` : ""}.</div>
              <p className="mt-1 text-xs">Searching again looks for companies that are not in the list yet. It runs 15 steps and takes about 10-12 minutes. Keep this page open while it runs.</p>
              <div className="mt-3 flex gap-2">
                <button onClick={() => void discover()} className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white">Yes, search again</button>
                <button onClick={() => setConfirming(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">No, show what we have</button>
              </div>
            </div>)}
          {progress && <div className="mt-3 text-sm text-slate-600">{progress}</div>}
          {err && <div className="mt-2 text-sm text-red-600">{err}</div>}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            {([["all", "All"], ["hot", `Hot (${hot.size})`], ["funding", "Funded"], ["india_office", "New India office"], ["bulk_hiring", "Bulk hiring"], ["campus_drive", "Campus drives"], ["hirers", `Job-board hirers (${hirers.length})`]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setKind(k)} className={`rounded-full border px-3 py-1 ${kind === k ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 text-slate-600"}`}>{l}</button>))}
            {showStartups && (<>
              <select value={angle} onChange={(e) => setAngle(e.target.value as typeof angle)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs"><option value="all">India + foreign</option><option value="indian">Indian only</option><option value="foreign_entering_india">Foreign, entering India</option></select>
              <label className="flex items-center gap-1.5 px-2 text-slate-600"><input type="checkbox" checked={jobsOnly} onChange={(e) => setJobsOnly(e.target.checked)} /> Has fresher roles</label></>)}
            {showHirers && kind !== "all" && (
              <select value={minOpenings} onChange={(e) => setMinOpenings(Number(e.target.value))} className="rounded-lg border border-slate-300 px-2 py-1 text-xs">{[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n}+ openings</option>)}</select>)}
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-semibold"><option value="mgmt">Sort: Management roles first</option><option value="new">Sort: Newest first</option></select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search companies" className="w-48 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
        </div>
        {shown.length === 0 && (!showHirers || shownHirers.length === 0) ? (
          <div className="p-8 text-center text-sm text-slate-500">{startups.length === 0 && hirers.length === 0 ? "No companies yet. The platform owner adds them with “Find new companies”." : "Nothing matches this filter."}</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {showHirers && shownHirers.slice(0, kind === "all" ? 15 : 150).map((h) => (
              <li key={`h-${h.name}`} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><span className="text-base font-bold text-slate-900">{h.name}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700"><Briefcase size={11} /> {h.count} fresher opening{h.count === 1 ? "" : "s"} on job boards</span>
                      {h.mgmt > 0 && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{h.mgmt} management</span>}
                      {h.tech > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{h.tech} tech</span>}</div>
                    <div className="mt-1 text-sm text-slate-600">{h.titles.join(" · ")}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{[h.cities.join(", "), h.portals.join(", ")].filter(Boolean).join(" · ")}</div>
                    <a href={h.link} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline">See a listing <ExternalLink size={11} /></a>
                  </div>
                  <button onClick={() => onFindHr(h.name)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700"><Search size={13} /> Find HR contacts</button>
                </div>
              </li>))}
            {showStartups && shown.map((s) => (
              <li key={s.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><span className="text-base font-bold text-slate-900">{s.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.india_angle === "indian" ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-sky-700"}`}>{s.india_angle === "indian" ? "Indian" : "Entering India"}</span>
                      {hot.has(s.id) && <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-700"><Flame size={11} /> Hot</span>}
                      <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">{SIGNAL_LABEL[s.signal] ?? "Funding"}</span>
                      {s.sector && <span className="text-xs text-slate-400">{s.sector}</span>}</div>
                    {hot.has(s.id) && <div className="mt-0.5 text-xs font-semibold text-orange-700">{(hot.get(s.id) ?? []).join(" · ")}</div>}
                    <div className="mt-0.5 text-xs text-slate-500">{[s.signal === "funding" ? s.funding_round : s.signal_note, s.signal === "funding" ? s.funding_amount : null, fmt(s.funding_date)].filter(Boolean).join(" · ")}{s.hq ? ` · ${s.hq}` : ""}</div>
                    {s.blurb && <p className="mt-1.5 max-w-2xl text-sm text-slate-600">{s.blurb}</p>}
                    <div className="mt-1.5 flex flex-wrap gap-4 text-xs font-semibold">
                      <a href={s.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-500 hover:underline">{s.signal === "funding" ? "Funding news" : "News"} <ExternalLink size={11} /></a>
                      {s.website && <a href={s.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-500 hover:underline">Website <ExternalLink size={11} /></a>}
                      {s.careers_url && <a href={s.careers_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-700 hover:underline">Careers page <ExternalLink size={11} /></a>}
                    </div>
                  </div>
                  <button onClick={() => onFindContacts(s.domain)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700"><Search size={13} /> Find founder & HR</button>
                </div>
                <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm">
                  {s.jobs_status === "found" ? (
                    <><div className="text-xs font-bold uppercase tracking-wide text-emerald-700">Fresher roles listed ({fmt(s.jobs_checked_at)})</div>
                      <ul className="mt-1.5 space-y-1">{[...s.jobs].sort((a, b) => KIND_RANK[roleKind(a.title)] - KIND_RANK[roleKind(b.title)]).map((j) => (<li key={j.url + j.title}><KindTag kind={roleKind(j.title)} /><a href={j.url} target="_blank" rel="noreferrer" className="font-semibold text-slate-800 hover:underline">{j.title}</a>{j.location && <span className="text-slate-500"> · {j.location}</span>}</li>))}</ul></>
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
