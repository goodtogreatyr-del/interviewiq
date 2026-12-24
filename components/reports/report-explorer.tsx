"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import VideoReport from "@/components/video-report";
import FullReport from "./full-report";
import KpiCompare from "./kpi-compare";
import MindMap from "./mind-map";
import { MIN_ANSWERS } from "@/lib/interviews/last-answer";
import { dayText, durationText, entriesFor, typeText, type ReportEntry, type ReportTab } from "@/lib/reports";

const TABS: Array<{ id: ReportTab; label: string; empty: string }> = [
  { id: "HR", label: "HR interviews", empty: "No HR reports yet. They appear here after an HR interview is assessed." },
  { id: "DOMAIN", label: "Domain interviews", empty: "No Domain reports yet. They appear here after a Domain interview is assessed." },
  { id: "VIDEO", label: "Video interviews", empty: "No on-camera reports yet. They appear here after a video interview is assessed." },
];

// The one report view of INTERVIEWIQ. A student sees their own; the placement team passes a student id.
export default function ReportExplorer({ studentId, heading, note }: { studentId?: string; heading: string; note: string }) {
  const [entries, setEntries] = useState<ReportEntry[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ReportTab | null>(null);
  const [domain, setDomain] = useState("all");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/reports/explorer${studentId ? `?student=${studentId}` : ""}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "The reports could not be loaded.");
      setEntries(data.entries);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The reports could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void load();
    const refresh = () => { void load(); };
    const events = ["interviewiq:hr-report-saved", "interviewiq:domain-report-saved", "interviewiq:video-saved"];
    events.forEach((e) => window.addEventListener(e, refresh));
    return () => events.forEach((e) => window.removeEventListener(e, refresh));
  }, [load]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.id, entriesFor(t.id, entries ?? []).length])) as Record<ReportTab, number>, [entries]);
  // open on the kind that was practised last
  const latest = useMemo(() => [...(entries ?? [])].filter((e) => e.hasReport).sort((a, b) => b.date.localeCompare(a.date))[0], [entries]);
  const active: ReportTab = tab ?? latest?.type ?? "HR";
  const full = useMemo(() => entriesFor(active, entries ?? []), [active, entries]);
  const domains = useMemo(() => [...new Set(full.map(typeText))], [full]);
  const list = useMemo(() => (domain === "all" ? full : full.filter((e) => typeText(e) === domain)), [full, domain]);
  const opened = entries?.find((e) => e.id === open) ?? null;
  const unscored = active === "VIDEO" ? (entries ?? []).filter((e) => e.mode !== "audio" && e.presenceOverall === null) : [];
  const reviewing = active === "VIDEO" ? (entries ?? []).filter((e) => e.mode === "deep" && e.hasReport && e.presenceOverall !== null && (e.recording?.deep_status === "running" || e.recording?.deep_status === "none")) : [];

  return (
    <section id="my-reports" className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-bold text-slate-900">{heading}</h2><p className="mt-1 text-sm leading-6 text-slate-500">{note}</p></div>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
      </div>

      <div role="tablist" aria-label="Kind of interview" className="mt-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {TABS.map((t) => (
          <button key={t.id} role="tab" type="button" aria-selected={active === t.id} onClick={() => { setTab(t.id); setDomain("all"); }}
            className={`rounded-lg px-2 py-2.5 text-xs font-semibold sm:text-sm ${active === t.id ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{t.label} <span className="text-slate-400">{entries ? counts[t.id] : ""}</span></button>
        ))}
      </div>

      {error && <p role="alert" className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      {!entries && !error && <p className="mt-5 text-sm text-slate-500">Loading reports…</p>}
      {entries && !full.length && <p className="mt-5 rounded-xl bg-slate-50 p-5 text-sm text-slate-600">{TABS.find((t) => t.id === active)?.empty}</p>}

      {full.length > 0 && (
        <>
          {domains.length > 1 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs"><span className="text-slate-500">Show</span>
              {["all", ...domains].map((d) => <button key={d} type="button" aria-pressed={domain === d} onClick={() => setDomain(d)} className={`rounded-full border px-3 py-1.5 font-semibold ${domain === d ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:border-slate-400"}`}>{d === "all" ? "All" : d}</button>)}
            </div>
          )}
          <div className="mt-6">
            <h3 className="text-base font-bold text-slate-900">Strengths and areas to improve</h3>
            <p className="mb-4 mt-1 text-xs leading-5 text-slate-500">Start with the overall picture. Open a branch to see it interview by interview.</p>
            <MindMap key={`${active}-${domain}`} tab={active} list={list} title={active === "HR" ? "HR" : active === "DOMAIN" ? "Domain" : "On camera"} onOpenReport={(e) => setOpen(e.id)} />
          </div>
          <div className="mt-9">
            <h3 className="text-base font-bold text-slate-900">Compare interviews side by side</h3>
            <p className="mb-4 mt-1 text-xs leading-5 text-slate-500">Read a skill from left to right. Click a date to open that interview&apos;s full report.</p>
            <KpiCompare key={`${active}-${domain}`} tab={active} list={list} onOpenReport={(e) => setOpen(e.id)} />
          </div>
        </>
      )}

      {reviewing.map((e) => <div key={e.id} className="mt-6"><p className="mb-2 text-sm font-semibold text-slate-800">{typeText(e)} · {dayText(e.date)}: full video review</p><VideoReport interviewId={e.id} mode={e.mode} presence={null} overall={null} recording={e.recording} hasReport onDone={() => void load()} /></div>)}
      {unscored.length > 0 && (
        <details className="mt-6 rounded-xl border border-slate-200 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">Videos without an on-camera report ({unscored.length})</summary>
          <div className="mt-3 space-y-4">{unscored.map((e) => (
            <div key={e.id} className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-sm text-slate-700"><b>{typeText(e)} · {dayText(e.date)}</b> · {durationText(e.seconds)}. {e.hasReport ? "The camera review was not saved for this interview." : e.answers < MIN_ANSWERS ? `Only ${e.answers} ${e.answers === 1 ? "answer was" : "answers were"} recorded; a report needs ${MIN_ANSWERS}.` : "The assessment has not been generated yet."}</p>
              <VideoReport interviewId={e.id} mode={e.mode} presence={null} overall={null} recording={e.recording} hasReport={e.hasReport} onDone={() => void load()} />
            </div>
          ))}</div>
        </details>
      )}

      {opened && <FullReport key={opened.id} entry={opened} onClose={() => setOpen(null)} onChanged={() => void load()} />}
    </section>
  );
}
