"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { pullEstimate, STARTER_ROLES } from "@/lib/jobs/starter";

type Source = {
  id: string; kind: string; label: string; actor_id: string; enabled: boolean; only_flagged: boolean;
  input_template: unknown; field_map: unknown; notes: string | null;
};
type Plan = {
  id: string; keyword: string; cities: string[]; exp_min: number | null; exp_max: number | null;
  max_jobs: number; portals: string[]; management_flag: boolean; enabled: boolean;
};
type Settings = {
  college_id: string; student_visible: boolean; ingest_secret: string; max_age_days: number;
  lookback_days: number; max_parallel_runs: number;
};
type Run = {
  id: string; kind: string; keyword: string | null; trigger: string; status: string; items_fetched: number;
  jobs_new: number; jobs_seen: number; jobs_rejected: number; error: string | null; created_at: string;
};
type Request = { id: string; keyword: string; status: string; created_at: string };

const PORTAL_LABEL: Record<string, string> = { naukri: "Naukri", linkedin: "LinkedIn Jobs", iimjobs: "iimjobs", linkedin_posts: "LinkedIn Posts" };
const inputCls = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-50";
const btn = "rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50";

export default function AdminClient({ canEdit }: { canEdit: boolean }) {
  const supabase = createClient();
  const [tab, setTab] = useState<"sources" | "plans" | "settings" | "runs">("sources");
  const [sources, setSources] = useState<Source[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [apifyOk, setApifyOk] = useState<boolean | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [s, p, st, r, rq] = await Promise.all([
      supabase.from("job_sources").select("*").order("created_at"),
      supabase.from("job_search_plans").select("*").order("created_at"),
      supabase.from("job_settings").select("*").maybeSingle(),
      supabase.from("job_runs").select("id, kind, keyword, trigger, status, items_fetched, jobs_new, jobs_seen, jobs_rejected, error, created_at").order("created_at", { ascending: false }).limit(40),
      supabase.from("job_keyword_requests").select("id, keyword, status, created_at").order("created_at", { ascending: false }).limit(30)
    ]);
    setSources((s.data ?? []) as Source[]);
    setPlans((p.data ?? []) as Plan[]);
    setSettings((st.data ?? null) as Settings | null);
    setRuns((r.data ?? []) as Run[]);
    setRequests((rq.data ?? []) as Request[]);
  }, [supabase]);

  useEffect(() => {
    load();
    fetch("/api/jobs/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "status" }) })
      .then((r) => r.json()).then((d) => setApifyOk(Boolean(d.apifyConfigured))).catch(() => setApifyOk(null));
  }, [load]);

  const active = runs.some((r) => r.status === "queued" || r.status === "running");
  useEffect(() => {
    if (!active || !canEdit) return;
    const timer = setInterval(async () => {
      await fetch("/api/jobs/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "collect" }) }).catch(() => {});
      load();
    }, 15000);
    return () => clearInterval(timer);
  }, [active, canEdit, load]);

  async function call(mode: string, extra: Record<string, unknown> = {}, label = mode) {
    setBusy(label);
    setMsg(null);
    try {
      const res = await fetch("/api/jobs/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, ...extra }) });
      const d = await res.json();
      if (!res.ok) setMsg({ ok: false, text: d.error ?? "Failed" });
      else setMsg({ ok: true, text: `Started ${d.started ?? 0} run(s)${d.failed ? `, ${d.failed} failed (see Run log)` : ""}. Results appear in the Run log in a minute or two.` });
      setTab("runs");
    } catch {
      setMsg({ ok: false, text: "Could not reach the server" });
    }
    setBusy(null);
    load();
  }

  return (
    <div className="mt-6">
      {apifyOk === false && (
        <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <b>Apify is not connected yet.</b> The APIFY_TOKEN setting is missing on the server, so no portal can be pulled. You can still set everything up here.
        </div>
      )}
      {msg && <div className={`mb-4 rounded-2xl border p-4 text-sm ${msg.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-red-300 bg-red-50 text-red-700"}`}>{msg.text}</div>}

      <div className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
        {([["sources", "Job sources"], ["plans", "Search plans"], ["settings", "Settings"], ["runs", "Run log"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? "bg-indigo-600 text-white" : "bg-white text-slate-600 border border-slate-200"}`}>{label}</button>
        ))}
      </div>

      {tab === "sources" && (
        <div className="mt-5 space-y-4">
          <p className="text-sm text-slate-500">One box per portal. Type the Apify actor (for example <code className="rounded bg-slate-100 px-1">username/actor-name</code>) and switch it on. If an actor does not perform, change the name here and save.</p>
          {sources.map((s) => (
            <SourceCard key={s.id} source={s} canEdit={canEdit} busy={busy} onTest={() => call("test", { kind: s.kind }, `test-${s.kind}`)} onSaved={load} setMsg={setMsg} />
          ))}
          {sources.length === 0 && <p className="text-sm text-slate-500">Loading sources…</p>}
        </div>
      )}

      {tab === "plans" && canEdit && settings && <StarterRoles plans={plans} sources={sources} collegeId={settings.college_id} busy={busy} onSaved={load} onPull={() => call("now", { days: 7 }, "now")} setMsg={setMsg} />}
      {tab === "plans" && <PlansTab plans={plans} requests={requests} canEdit={canEdit} collegeId={settings?.college_id ?? null} onChange={load} setMsg={setMsg} />}

      {tab === "settings" && settings && (
        <SettingsTab settings={settings} canEdit={canEdit} busy={busy} onRunNow={() => call("now", {}, "now")} onCollect={() => call("collect", {}, "collect")} onSaved={load} setMsg={setMsg} />
      )}

      {tab === "runs" && active && <p role="status" className="mt-5 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900"><b>Bringing jobs now.</b> {runs.filter((r) => r.status === "running").length} searches running, {runs.filter((r) => r.status === "queued").length}{runs.length >= 40 ? " or more" : ""} waiting. Keep this page open until this message goes away.</p>}
      {tab === "runs" && (
        <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500"><tr>{["When", "Source", "Keyword", "Type", "Status", "Fetched", "New", "Already had", "Dropped", "Note"].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="whitespace-nowrap px-3 py-2">{new Date(r.created_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                  <td className="px-3 py-2">{PORTAL_LABEL[r.kind] ?? r.kind}</td>
                  <td className="px-3 py-2">{r.keyword}</td>
                  <td className="px-3 py-2">{r.trigger}</td>
                  <td className={`px-3 py-2 font-semibold ${r.status === "succeeded" ? "text-emerald-600" : r.status === "failed" ? "text-red-600" : "text-amber-600"}`}>{r.status}</td>
                  <td className="px-3 py-2">{r.items_fetched}</td><td className="px-3 py-2">{r.jobs_new}</td><td className="px-3 py-2">{r.jobs_seen}</td><td className="px-3 py-2">{r.jobs_rejected}</td>
                  <td className="max-w-[220px] px-3 py-2 text-red-600">{r.error}</td>
                </tr>
              ))}
              {runs.length === 0 && <tr><td colSpan={10} className="px-3 py-6 text-center text-slate-500">No runs yet. Use “Test run” on a source or “Run all plans now” in Settings.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SourceCard({ source, canEdit, busy, onTest, onSaved, setMsg }: {
  source: Source; canEdit: boolean; busy: string | null; onTest: () => void; onSaved: () => void;
  setMsg: (m: { ok: boolean; text: string } | null) => void;
}) {
  const supabase = createClient();
  const [actor, setActor] = useState(source.actor_id);
  const [enabled, setEnabled] = useState(source.enabled);
  const [template, setTemplate] = useState(JSON.stringify(source.input_template, null, 2));
  const [fieldMap, setFieldMap] = useState(JSON.stringify(source.field_map ?? {}, null, 2));
  const [notes, setNotes] = useState(source.notes ?? "");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    let tpl: unknown;
    let fm: unknown;
    try { tpl = JSON.parse(template); fm = JSON.parse(fieldMap || "{}"); } catch { setMsg({ ok: false, text: "The advanced settings are not valid JSON. Fix the brackets and quotes and save again." }); return; }
    setSaving(true);
    const { error } = await supabase.from("job_sources").update({ actor_id: actor.trim(), enabled, input_template: tpl, field_map: fm, notes: notes || null, updated_at: new Date().toISOString() }).eq("id", source.id);
    setSaving(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: `${source.label} saved.` });
    onSaved();
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900">{source.label}</h3>
          <p className="text-xs text-slate-500">{source.only_flagged ? "Runs only for keywords marked management / finance. " : ""}{source.notes}</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <input type="checkbox" checked={enabled} disabled={!canEdit} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4" /> {enabled ? "On" : "Off"}
        </label>
      </div>
      <label className="mt-4 block text-xs font-semibold text-slate-600">Apify actor
        <input value={actor} disabled={!canEdit} onChange={(e) => setActor(e.target.value)} placeholder="username/actor-name" className={`${inputCls} mt-1`} />
      </label>
      <button type="button" onClick={() => setOpen(!open)} className="mt-3 text-xs font-semibold text-indigo-600">{open ? "Hide" : "Show"} advanced (request template and field mapping)</button>
      {open && (
        <div className="mt-3 space-y-3">
          <label className="block text-xs font-semibold text-slate-600">Request sent to the actor
            <textarea value={template} disabled={!canEdit} onChange={(e) => setTemplate(e.target.value)} rows={9} className={`${inputCls} mt-1 font-mono text-xs`} />
          </label>
          <p className="text-xs text-slate-500">Placeholders filled automatically: {"{{keyword}} {{city}} {{exp_min}} {{exp_max}} {{max_jobs}} {{days}} {{linkedin_date}} {{posted_limit}}"}. Empty ones are left out.</p>
          <label className="block text-xs font-semibold text-slate-600">Field mapping (only if a new actor uses different field names)
            <textarea value={fieldMap} disabled={!canEdit} onChange={(e) => setFieldMap(e.target.value)} rows={3} className={`${inputCls} mt-1 font-mono text-xs`} />
          </label>
          <label className="block text-xs font-semibold text-slate-600">Notes<input value={notes} disabled={!canEdit} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} mt-1`} /></label>
        </div>
      )}
      {canEdit && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={save} disabled={saving} className={`${btn} bg-indigo-600 text-white`}>{saving ? "Saving…" : "Save"}</button>
          <button onClick={onTest} disabled={busy !== null} className={`${btn} border border-slate-300 bg-white text-slate-700`}>{busy === `test-${source.kind}` ? "Starting…" : "Test run (5 jobs)"}</button>
        </div>
      )}
    </div>
  );
}

function StarterRoles({ plans, sources, collegeId, busy, onSaved, onPull, setMsg }: {
  plans: Plan[]; sources: Source[]; collegeId: string; busy: string | null; onSaved: () => Promise<void>; onPull: () => void;
  setMsg: (m: { ok: boolean; text: string } | null) => void;
}) {
  const supabase = createClient();
  const [picked, setPicked] = useState<string[]>(STARTER_ROLES.map((r) => r.keyword));
  const [cities, setCities] = useState("Delhi, Gurgaon, Noida");
  const [volume, setVolume] = useState("60");
  const [saving, setSaving] = useState(false);
  const cityList = [...new Set(cities.split(",").map((c) => c.trim()).filter(Boolean))].slice(0, 6);
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const rows = STARTER_ROLES.filter((r) => picked.includes(r.keyword)).map((r) => ({ keyword: r.keyword, cities: cityList, exp_min: 0, exp_max: 3, max_jobs: Number(volume), portals: ["naukri", "linkedin", "iimjobs"], management_flag: r.management, enabled: true }));
  // a pull runs every search that is switched on, so the estimate counts those too
  const others = plans.filter((p) => p.enabled && !rows.some((r) => same(r.keyword, p.keyword)));
  const cost = pullEstimate([...rows, ...others], sources);

  async function save(pull: boolean) {
    if (!rows.length) { setMsg({ ok: false, text: "Tick at least one role." }); return; }
    if (pull && !window.confirm(`This uses your Apify balance: at most about $${cost.dollars.toFixed(2)} for up to ${cost.jobs} jobs. Bring jobs now?`)) return;
    setSaving(true); setMsg(null);
    for (const r of rows) {
      const old = plans.find((p) => same(p.keyword, r.keyword));
      const { error } = old ? await supabase.from("job_search_plans").update(r).eq("id", old.id) : await supabase.from("job_search_plans").insert({ ...r, college_id: collegeId });
      if (error) { setSaving(false); setMsg({ ok: false, text: `“${r.keyword}” could not be saved. Nothing was fetched. ${error.message}` }); await onSaved(); return; }
    }
    setSaving(false);
    await onSaved();
    if (pull) onPull(); else setMsg({ ok: true, text: `${rows.length} roles saved. No jobs were fetched yet.` });
  }

  return (
    <section className="mt-5 rounded-2xl border-2 border-emerald-300 bg-white p-5">
      <h3 className="font-bold text-slate-900">Popular roles for MBA students</h3>
      <p className="mt-1 text-sm text-slate-600">The student board can only show jobs that were brought in for a role. Tick the roles and bring their jobs from Naukri, LinkedIn and iimjobs.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{STARTER_ROLES.map((r) => <label key={r.keyword} className="flex items-center gap-2 text-sm font-medium text-slate-800"><input type="checkbox" className="h-4 w-4" checked={picked.includes(r.keyword)} onChange={() => setPicked((c) => (c.includes(r.keyword) ? c.filter((x) => x !== r.keyword) : [...c, r.keyword]))} /> {r.keyword}</label>)}</div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-600">Cities<input value={cities} onChange={(e) => setCities(e.target.value)} placeholder="Leave empty for all of India" className={`${inputCls} mt-1`} /></label>
        <label className="text-xs font-semibold text-slate-600">Jobs for each role from each portal<select value={volume} onChange={(e) => setVolume(e.target.value)} className={`${inputCls} mt-1`}><option value="30">Up to 30</option><option value="60">Up to 60</option><option value="100">Up to 100</option></select></label>
      </div>
      <p className="mt-4 text-sm text-slate-700">One pull brings <b>up to {cost.jobs} jobs</b> and costs <b>at most about ${cost.dollars.toFixed(2)}</b> from your Apify balance. You pay only for the jobs that are found.{others.length > 0 && ` This includes ${others.length} other ${others.length === 1 ? "search" : "searches"} switched on below.`}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" disabled={saving || busy !== null} onClick={() => void save(true)} className={`${btn} bg-emerald-600 text-white`}>{saving ? "Saving…" : busy === "now" ? "Starting…" : "Save and bring jobs now"}</button>
        <button type="button" disabled={saving || busy !== null} onClick={() => void save(false)} className={`${btn} border border-slate-300 bg-white text-slate-700`}>Only save</button>
      </div>
    </section>
  );
}

function PlansTab({ plans, requests, canEdit, collegeId, onChange, setMsg }: {
  plans: Plan[]; requests: Request[]; canEdit: boolean; collegeId: string | null; onChange: () => void;
  setMsg: (m: { ok: boolean; text: string } | null) => void;
}) {
  const supabase = createClient();
  const [keyword, setKeyword] = useState("");
  const [cities, setCities] = useState("");
  const [expMin, setExpMin] = useState("0");
  const [expMax, setExpMax] = useState("3");
  const [volume, setVolume] = useState("50");
  const [portals, setPortals] = useState<string[]>(["naukri", "linkedin"]);
  const [mgmt, setMgmt] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!collegeId) return;
    if (portals.length === 0) { setMsg({ ok: false, text: "Pick at least one portal." }); return; }
    const { error } = await supabase.from("job_search_plans").insert({
      college_id: collegeId, keyword: keyword.trim(),
      cities: cities.split(",").map((c) => c.trim()).filter(Boolean),
      exp_min: expMin === "" ? null : Number(expMin), exp_max: expMax === "" ? null : Number(expMax),
      max_jobs: Math.min(500, Math.max(1, Number(volume) || 50)), portals, management_flag: mgmt
    });
    if (error) setMsg({ ok: false, text: error.message });
    else { setMsg({ ok: true, text: "Keyword added." }); setKeyword(""); }
    onChange();
  }
  const toggle = (p: string) => setPortals((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  return (
    <div className="mt-5 space-y-5">
      {canEdit && (
        <form onSubmit={add} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600 lg:col-span-2">Keyword<input required minLength={2} value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="e.g. marketing executive" className={`${inputCls} mt-1`} /></label>
          <label className="text-xs font-semibold text-slate-600 lg:col-span-2">Cities (comma separated)<input value={cities} onChange={(e) => setCities(e.target.value)} placeholder="Delhi, Noida, Gurugram" className={`${inputCls} mt-1`} /></label>
          <label className="text-xs font-semibold text-slate-600">Experience from (yrs)<input type="number" min={0} value={expMin} onChange={(e) => setExpMin(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className="text-xs font-semibold text-slate-600">Experience to (yrs)<input type="number" min={0} value={expMax} onChange={(e) => setExpMax(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className="text-xs font-semibold text-slate-600">Jobs per portal<input type="number" min={1} max={500} value={volume} onChange={(e) => setVolume(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <div className="text-xs font-semibold text-slate-600">Portals
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">{Object.entries(PORTAL_LABEL).map(([k, v]) => <label key={k} className="flex items-center gap-1 font-medium"><input type="checkbox" checked={portals.includes(k)} onChange={() => toggle(k)} /> {v}</label>)}</div>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 lg:col-span-3"><input type="checkbox" checked={mgmt} onChange={(e) => setMgmt(e.target.checked)} /> Management / finance role (also search iimjobs)</label>
          <div className="flex items-end"><button className={`${btn} bg-indigo-600 text-white`}>Add keyword</button></div>
        </form>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="min-w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500"><tr>{["Keyword", "Cities", "Experience", "Jobs / portal", "Portals", "On", ""].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="px-3 py-2 font-semibold text-slate-800">{p.keyword}{p.management_flag && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px]">mgmt</span>}</td>
                <td className="px-3 py-2">{p.cities.join(", ") || "Anywhere"}</td>
                <td className="px-3 py-2">{p.exp_min ?? "–"} to {p.exp_max ?? "–"} yrs</td>
                <td className="px-3 py-2">{p.max_jobs}</td>
                <td className="px-3 py-2">{p.portals.map((x) => PORTAL_LABEL[x] ?? x).join(", ")}</td>
                <td className="px-3 py-2"><input type="checkbox" checked={p.enabled} disabled={!canEdit} onChange={async (e) => { await supabase.from("job_search_plans").update({ enabled: e.target.checked }).eq("id", p.id); onChange(); }} /></td>
                <td className="px-3 py-2">{canEdit && <button className="font-semibold text-red-600" onClick={async () => { if (confirm(`Remove “${p.keyword}”?`)) { await supabase.from("job_search_plans").delete().eq("id", p.id); onChange(); } }}>Remove</button>}</td>
              </tr>
            ))}
            {plans.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">No keywords yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {requests.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-bold text-slate-900">Keywords students asked for</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3">
                <span>{r.keyword} <span className="text-xs text-slate-400">({r.status})</span></span>
                {canEdit && r.status === "open" && (
                  <span className="flex gap-3 text-xs font-semibold">
                    <button className="text-emerald-600" onClick={async () => { await supabase.from("job_keyword_requests").update({ status: "added" }).eq("id", r.id); setKeyword(r.keyword); onChange(); }}>Use it</button>
                    <button className="text-slate-500" onClick={async () => { await supabase.from("job_keyword_requests").update({ status: "declined" }).eq("id", r.id); onChange(); }}>Decline</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SettingsTab({ settings, canEdit, busy, onRunNow, onCollect, onSaved, setMsg }: {
  settings: Settings; canEdit: boolean; busy: string | null; onRunNow: () => void; onCollect: () => void; onSaved: () => void;
  setMsg: (m: { ok: boolean; text: string } | null) => void;
}) {
  const supabase = createClient();
  const [visible, setVisible] = useState(settings.student_visible);
  const [maxAge, setMaxAge] = useState(String(settings.max_age_days));
  const [lookback, setLookback] = useState(String(settings.lookback_days));
  const [parallel, setParallel] = useState(String(settings.max_parallel_runs));
  const [reveal, setReveal] = useState(false);

  async function save() {
    const { error } = await supabase.from("job_settings").update({
      student_visible: visible, max_age_days: Number(maxAge) || 14, lookback_days: Number(lookback) || 2,
      max_parallel_runs: Number(parallel) || 4, updated_at: new Date().toISOString()
    }).eq("college_id", settings.college_id);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Settings saved." });
    onSaved();
  }
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const tickUrl = `${origin}/api/jobs/tick?plan=1&secret=${settings.ingest_secret}`;

  return (
    <div className="mt-5 space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <label className="flex items-center gap-3 text-sm font-bold text-slate-900">
          <input type="checkbox" className="h-5 w-5" checked={visible} disabled={!canEdit} onChange={(e) => setVisible(e.target.checked)} />
          Show the Job Search board to students
        </label>
        <p className="mt-1 text-xs text-slate-500">While this is off, students see “Coming soon”. Placement team can always preview the board.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-slate-600">Keep jobs for (days)<input type="number" min={1} max={90} value={maxAge} disabled={!canEdit} onChange={(e) => setMaxAge(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className="text-xs font-semibold text-slate-600">Look back when pulling (days)<input type="number" min={1} max={30} value={lookback} disabled={!canEdit} onChange={(e) => setLookback(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className="text-xs font-semibold text-slate-600">Runs at the same time<input type="number" min={1} max={20} value={parallel} disabled={!canEdit} onChange={(e) => setParallel(e.target.value)} className={`${inputCls} mt-1`} /></label>
        </div>
        {canEdit && <button onClick={save} className={`${btn} mt-4 bg-indigo-600 text-white`}>Save settings</button>}
      </div>

      {canEdit && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-bold text-slate-900">Pull jobs</h3>
          <p className="mt-1 text-xs text-slate-500">Runs every switched-on source for every switched-on keyword. This uses your Apify credits.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={onRunNow} disabled={busy !== null} className={`${btn} bg-emerald-600 text-white`}>{busy === "now" ? "Starting…" : "Run all plans now"}</button>
            <button onClick={onCollect} disabled={busy !== null} className={`${btn} border border-slate-300 bg-white text-slate-700`}>{busy === "collect" ? "Checking…" : "Collect finished results"}</button>
          </div>
        </div>
      )}

      {canEdit && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-bold text-slate-900">Daily schedule link</h3>
          <p className="mt-1 text-xs text-slate-500">A scheduler opens this private link every morning to start the daily pull. Keep it secret; anyone with it can start pulls.</p>
          <div className="mt-3 break-all rounded-xl bg-slate-50 p-3 font-mono text-[11px] text-slate-700">{reveal ? tickUrl : `${origin}/api/jobs/tick?plan=1&secret=••••••••••••••••`}</div>
          <button onClick={() => setReveal(!reveal)} className="mt-2 text-xs font-semibold text-indigo-600">{reveal ? "Hide" : "Show"} link</button>
        </div>
      )}
    </div>
  );
}
