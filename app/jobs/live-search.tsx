"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PORTAL_NAMES } from "@/lib/jobs/board";

type Portal = { kind: string; checked_at: string | null; status: string | null; found: number | null; new: number | null };
type State = { running: boolean; fresh: boolean; checked_at: string | null; portals: Portal[]; state?: string; scope?: string };
export const LIVE_FLAG = "jobs-live-search";

const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 2 ? "just now" : m < 60 ? `${m} minutes ago` : m < 1440 ? `${Math.round(m / 60)} ${Math.round(m / 60) === 1 ? "hour" : "hours"} ago` : `${Math.round(m / 1440)} ${Math.round(m / 1440) === 1 ? "day" : "days"} ago`; };

// Saved jobs are already on the page. This box asks the portals for what is new, only after the student pressed Search,
// and adds the new jobs portal by portal. The database decides whether a portal has to be asked at all.
type Ask = { role: string; city: string; company?: string; portal?: string; exp?: number | null; salary?: number | null; days?: number };
export default function LiveSearch({ role, city, company = "", portal = "", exp = null, salary = null, days = 7 }: Ask) {
  const router = useRouter();
  const [info, setInfo] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [asked, setAsked] = useState(false);
  const alive = useRef(true);
  const done = useRef("");

  const show = useCallback((next: State) => {
    if (!alive.current) return;
    setInfo((old) => ({ ...next, state: next.state ?? old?.state, scope: next.scope ?? old?.scope }));
    // bring new jobs onto the page each time a portal finishes
    const finished = next.portals.filter((p) => p.status === "succeeded").map((p) => `${p.kind}${p.checked_at}`).join("|");
    if (done.current && done.current !== `x${finished}`) router.refresh();
    done.current = `x${finished}`;
  }, [router]);

  const ask = useCallback(async (start: boolean) => {
    setError("");
    if (start) setAsked(true);
    const { data, error: failed } = await createClient().rpc(start ? "job_search_request" : "job_search_status", { p_role: role, p_city: city, p_company: company, p_portal: portal, p_exp: exp, p_salary: salary, p_days: days });
    if (!alive.current) return;
    if (failed) { if (start) setError(/^Type a role/.test(failed.message) ? failed.message : "New jobs could not be checked. Saved jobs are shown below."); return; }
    show(data as State);
  }, [role, city, company, portal, exp, salary, days, show]);

  useEffect(() => {
    alive.current = true;
    let start = false;
    try { start = sessionStorage.getItem(LIVE_FLAG) === "1"; sessionStorage.removeItem(LIVE_FLAG); } catch { /* private window: the button below still works */ }
    void ask(start);
    return () => { alive.current = false; };
  }, [ask]);

  const running = Boolean(info?.running);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => void ask(false), 4000);
    return () => window.clearInterval(t);
  }, [running, ask]);

  if (error) return <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">{error}</p>;
  if (!info || !info.portals.length) return asked && !info ? <p role="status" className="mt-4 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950"><Loader2 size={16} className="animate-spin" /> Checking for new jobs…</p> : null;

  const failed = info.portals.filter((p) => p.status === "failed" && !(p.checked_at && Date.now() - new Date(p.checked_at).getTime() < 86400000)).map((p) => PORTAL_NAMES[p.kind]);
  const added = info.portals.reduce((n, p) => n + (p.status === "succeeded" ? p.new ?? 0 : 0), 0);
  if (running) return (
    <div role="status" className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
      <p className="font-semibold">Looking for new “{role}” jobs{company && ` at ${company}`}{city && ` in ${city}`}. You can use the saved jobs below while you wait.</p>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">{info.portals.map((p) => { const busy = p.status === "queued" || p.status === "running"; return <li key={p.kind} className="inline-flex items-center gap-1.5">{busy ? <Loader2 size={15} className="animate-spin" /> : p.status === "failed" ? <AlertCircle size={15} className="text-amber-700" /> : <CheckCircle2 size={15} className="text-emerald-700" />}{PORTAL_NAMES[p.kind]}: {busy ? "searching" : p.status === "failed" ? "no answer" : p.status === "succeeded" ? `${p.new ?? 0} new` : "up to date"}</li>; })}</ul>
    </div>
  );
  if (asked && info.state === "cap") return <p role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">{info.scope === "student" ? "You have used all your new searches for today." : "Your college has used all its new searches for today."} Saved jobs are shown below, and new searches open again tomorrow.</p>;

  const button = !info.fresh && <button type="button" onClick={() => void ask(true)} className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 underline"><RefreshCw size={14} /> {info.checked_at || failed.length ? "Check again for new jobs" : "Look for new jobs on the portals"}</button>;
  return (
    <p role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
      {info.checked_at && <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={15} className="text-emerald-600" /> {asked && info.state === "running" ? (added ? `${added} new ${added === 1 ? "job" : "jobs"} added.` : "No new jobs since the last check.") : `Portals checked ${ago(info.checked_at)}.`}</span>}
      {failed.length > 0 && <span className="text-amber-800">{failed.join(" and ")} did not answer.</span>}
      {button}
    </p>
  );
}
