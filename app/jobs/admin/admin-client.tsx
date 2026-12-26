"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { searchCost } from "@/lib/jobs/starter";

type Source = {
  id: string; kind: string; label: string; actor_id: string; enabled: boolean; only_flagged: boolean;
  input_template: unknown; field_map: unknown; notes: string | null; search_max: number;
};
type SavedSearch = { search_key: string; role: string; city: string; filters?: string; times_requested: number; last_requested_at: string };
type Settings = {
  college_id: string; student_visible: boolean; ingest_secret: string; max_age_days: number;
  max_parallel_runs: number; search_student_daily: number; search_college_daily: number; resume_ai_daily: number; hot_max_posts: number; hot_cache_hours: number; hot_daily_cap: number; hot_student_daily: number; email_apply_daily: number;
};
type Run = {
  id: string; kind: string; keyword: string | null; trigger: string; status: string; items_fetched: number;
  jobs_new: number; jobs_seen: number; jobs_rejected: number; error: string | null; created_at: string;
};

const PORTAL_LABEL: Record<string, string> = { naukri: "Naukri", linkedin: "LinkedIn Jobs", iimjobs: "iimjobs", linkedin_posts: "LinkedIn Posts" };
const inputCls = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-50";
const btn = "rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50";

type Tab = "settings" | "portals" | "activity" | "interviewer" | "health";
const TABS: Array<[Tab, string]> = [["settings", "Settings"], ["portals", "Job portals"], ["activity", "Search log"], ["interviewer", "AI interviewer"], ["health", "System health"]];

// One page, one row of tabs: every setting is in exactly one place.
export default function AdminClient({ canEdit, interviewer, health }: { canEdit: boolean; interviewer: ReactNode; health: ReactNode }) {
  const supabase = createClient();
  const [tab, setTabState] = useState<Tab>("settings");
  const [sources, setSources] = useState<Source[]>([]);
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [apifyOk, setApifyOk] = useState<boolean | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // the address keeps the tab, so a link such as /jobs/admin#system-health opens the right one
  const setTab = (t: Tab) => { setTabState(t); setMsg(null); window.history.replaceState(null, "", t === "settings" ? window.location.pathname : `#${t === "health" ? "system-health" : t}`); };
  useEffect(() => {
    const h = window.location.hash.replace("#", "");
    const t = h === "system-health" ? "health" : (TABS.find(([k]) => k === h)?.[0] ?? null);
    if (t) setTabState(t);
  }, []);

  const load = useCallback(async () => {
    const [s, p, st, r] = await Promise.all([
      supabase.from("job_sources").select("*").order("created_at"),
      supabase.from("job_searches").select("search_key, role, city, filters, times_requested, last_requested_at").order("last_requested_at", { ascending: false }).limit(100),
      supabase.from("job_settings").select("*").maybeSingle(),
      supabase.from("job_runs").select("id, kind, keyword, trigger, status, items_fetched, jobs_new, jobs_seen, jobs_rejected, error, created_at").order("created_at", { ascending: false }).limit(40)
    ]);
    setSources((s.data ?? []) as Source[]);
    setSearches((p.data ?? []) as SavedSearch[]);
    setSettings((st.data ?? null) as Settings | null);
    setRuns((r.data ?? []) as Run[]);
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
      setTab("activity");
      if (!res.ok) setMsg({ ok: false, text: d.error ?? "Failed" });
      else setMsg({ ok: true, text: mode === "collect" ? "Checked. Finished results are in the list below." : `Started ${d.started ?? 0} run(s)${d.failed ? `, ${d.failed} failed (see the list below)` : ""}. Results appear below in a minute or two.` });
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

      <div role="tablist" aria-label="Setup sections" className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>{label}</button>
        ))}
      </div>
      {msg && <div role="status" className={`mt-4 rounded-2xl border p-4 text-sm ${msg.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-red-300 bg-red-50 text-red-700"}`}>{msg.text}</div>}

      {tab === "settings" && settings && <SettingsTab key={JSON.stringify(settings)} settings={settings} sources={sources} canEdit={canEdit} onSaved={load} setMsg={setMsg} />}
      {tab === "settings" && !settings && <p className="mt-5 text-sm text-slate-500">Loading…</p>}

      {tab === "portals" && (
        <div className="mt-5 space-y-4">
          <p className="text-sm text-slate-500">One box for each portal. Switch a portal off and student searches skip it. Type the Apify actor (for example <code className="rounded bg-slate-100 px-1">username/actor-name</code>). If an actor does not perform, change the name here and save.</p>
          {sources.map((s) => (
            <SourceCard key={s.id} source={s} canEdit={canEdit} busy={busy} onTest={() => call("test", { kind: s.kind }, `test-${s.kind}`)} onSaved={load} setMsg={setMsg} />
          ))}
          {sources.length === 0 && <p className="text-sm text-slate-500">Loading portals…</p>}
        </div>
      )}

      {tab === "activity" && <ActivityTab searches={searches} runs={runs} active={active} canEdit={canEdit} busy={busy} onCollect={() => call("collect", {}, "collect")} />}
      {tab === "interviewer" && <div className="mt-5">{interviewer}</div>}
      {tab === "health" && <div className="mt-5">{health ?? <p className="text-sm text-slate-500">System health is not available for this account.</p>}</div>}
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
  const [volume, setVolume] = useState(String(source.search_max));
  const [notes, setNotes] = useState(source.notes ?? "");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    let tpl: unknown;
    let fm: unknown;
    try { tpl = JSON.parse(template); fm = JSON.parse(fieldMap || "{}"); } catch { setMsg({ ok: false, text: "The advanced settings are not valid JSON. Fix the brackets and quotes and save again." }); return; }
    setSaving(true);
    const { error } = await supabase.from("job_sources").update({ actor_id: actor.trim(), enabled, search_max: Math.min(100, Math.max(5, Math.floor(Number(volume) || 30))), input_template: tpl, field_map: fm, notes: notes || null, updated_at: new Date().toISOString() }).eq("id", source.id);
    setSaving(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: `${source.label} saved.` });
    onSaved();
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900">{source.label}</h3>
          <p className="text-xs text-slate-500">{source.notes}</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <input type="checkbox" checked={enabled} disabled={!canEdit} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4" /> {enabled ? "On" : "Off"}
        </label>
      </div>
      <label className="mt-4 block text-xs font-semibold text-slate-600">Apify actor
        <input value={actor} disabled={!canEdit} onChange={(e) => setActor(e.target.value)} placeholder="username/actor-name" className={`${inputCls} mt-1`} />
      </label>
      {source.kind !== "linkedin_posts" && <label className="mt-3 block text-xs font-semibold text-slate-600">Most jobs to bring for one search<input type="number" min={5} max={100} value={volume} disabled={!canEdit} onChange={(e) => setVolume(e.target.value)} className={`${inputCls} mt-1 sm:max-w-[160px]`} /></label>}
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

function SettingsTab({ settings, sources, canEdit, onSaved, setMsg }: {
  settings: Settings; sources: Source[]; canEdit: boolean; onSaved: () => void;
  setMsg: (m: { ok: boolean; text: string } | null) => void;
}) {
  const supabase = createClient();
  const [visible, setVisible] = useState(settings.student_visible);
  const [mine, setMine] = useState(String(settings.search_student_daily));
  const [all, setAll] = useState(String(settings.search_college_daily));
  const [rewrites, setRewrites] = useState(String(settings.resume_ai_daily ?? 8));
  const [maxAge, setMaxAge] = useState(String(settings.max_age_days));
  const [hotPosts, setHotPosts] = useState(String(settings.hot_max_posts ?? 25));
  const [hotHours, setHotHours] = useState(String(settings.hot_cache_hours ?? 24));
  const [hotAll, setHotAll] = useState(String(settings.hot_daily_cap ?? 15));
  const [hotMine, setHotMine] = useState(String(settings.hot_student_daily ?? 4));
  const [mails, setMails] = useState(String(settings.email_apply_daily ?? 20));
  const [parallel, setParallel] = useState(String(settings.max_parallel_runs));
  const [saving, setSaving] = useState(false);
  const one = searchCost(sources);
  const whole = (v: string, min: number, max: number, empty: number) => (v.trim() === "" ? empty : Math.min(max, Math.max(min, Math.floor(Number(v) || 0))));

  async function save() {
    setSaving(true);
    const { error } = await supabase.from("job_settings").update({
      student_visible: visible, search_student_daily: whole(mine, 0, 50, 5), search_college_daily: whole(all, 0, 500, 30), resume_ai_daily: whole(rewrites, 0, 50, 8),
      max_age_days: whole(maxAge, 1, 90, 14), max_parallel_runs: whole(parallel, 1, 20, 4), hot_max_posts: whole(hotPosts, 5, 100, 25), hot_cache_hours: whole(hotHours, 1, 168, 24), hot_daily_cap: whole(hotAll, 0, 200, 15), hot_student_daily: whole(hotMine, 0, 50, 4), email_apply_daily: whole(mails, 0, 100, 20), updated_at: new Date().toISOString(),
    }).eq("college_id", settings.college_id);
    setSaving(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Settings saved." });
    onSaved();
  }
  const card = "rounded-2xl border border-slate-200 bg-white p-5";
  const field = "text-xs font-semibold text-slate-600";
  return (
    <div className="mt-5 space-y-5">
      <section className={card}>
        <label className="flex items-center gap-3 text-sm font-bold text-slate-900">
          <input type="checkbox" className="h-5 w-5" checked={visible} disabled={!canEdit} onChange={(e) => setVisible(e.target.checked)} />
          Show Job Search to students
        </label>
        <p className="mt-1 text-xs text-slate-500">While this is off, students see “Coming soon”. The placement team can always preview it.</p>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">Student limits in 24 hours</h3>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">These keep your Apify and OpenAI bills under control. A role and city already searched in the last 24 hours costs nothing and does not count. After a limit is reached, students still see saved jobs and can edit resumes by hand.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className={field}>New job searches for each student<input type="number" min={0} max={50} value={mine} disabled={!canEdit} onChange={(e) => setMine(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className={field}>New job searches for the whole college<input type="number" min={0} max={500} value={all} disabled={!canEdit} onChange={(e) => setAll(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className={field}>AI resume rewrites for each student<input type="number" min={0} max={50} value={rewrites} disabled={!canEdit} onChange={(e) => setRewrites(e.target.value)} className={`${inputCls} mt-1`} /></label>
        </div>
        <ul className="mt-4 space-y-1 text-sm text-slate-700">
          <li>One new job search costs <b>at most about ${one.toFixed(2)}</b> from Apify, so a full day costs <b>at most about ${(one * whole(all, 0, 500, 30)).toFixed(2)}</b>.</li>
          <li>One AI resume rewrite (a new resume, a copy for another role, or tailoring for one job) costs <b>about $0.05</b> from OpenAI.</li>
        </ul>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">Hot posts (LinkedIn hiring posts)</h3>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">A search done within the reuse time opens at once and costs nothing. An older search fetches only the posts that are new since the last fetch.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={field}>Posts in one fetch<input type="number" min={5} max={100} value={hotPosts} disabled={!canEdit} onChange={(e) => setHotPosts(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className={field}>Reuse a search for (hours)<input type="number" min={1} max={168} value={hotHours} disabled={!canEdit} onChange={(e) => setHotHours(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className={field}>Fresh fetches for the college in a day<input type="number" min={0} max={200} value={hotAll} disabled={!canEdit} onChange={(e) => setHotAll(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className={field}>Fresh fetches for each student in a day<input type="number" min={0} max={50} value={hotMine} disabled={!canEdit} onChange={(e) => setHotMine(e.target.value)} className={`${inputCls} mt-1`} /></label>
        </div>
        <ul className="mt-3 space-y-1 text-sm text-slate-700">
          <li>One fetch costs <b>at most about ${(whole(hotPosts, 5, 100, 25) * 0.002).toFixed(2)}</b> (about $0.002 a post), so a full day costs <b>at most about ${(whole(hotPosts, 5, 100, 25) * 0.002 * whole(hotAll, 0, 200, 15)).toFixed(2)}</b>.</li>
          <li>About 4 in 10 posts are dropped after the fetch: job seekers, other roles and jobs outside India.</li>
        </ul>
        <label className={`${field} mt-4 block max-w-xs`}>Emails each student can send in 24 hours (Apply by email)<input type="number" min={0} max={100} value={mails} disabled={!canEdit} onChange={(e) => setMails(e.target.value)} className={`${inputCls} mt-1`} /></label>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">Jobs</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
          <label className={field}>Keep jobs for (days)<input type="number" min={1} max={90} value={maxAge} disabled={!canEdit} onChange={(e) => setMaxAge(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className={field}>Portal requests at the same time<input type="number" min={1} max={20} value={parallel} disabled={!canEdit} onChange={(e) => setParallel(e.target.value)} className={`${inputCls} mt-1`} /></label>
        </div>
      </section>

      {canEdit && <button type="button" onClick={() => void save()} disabled={saving} className={`${btn} bg-indigo-600 text-white`}>{saving ? "Saving…" : "Save settings"}</button>}
    </div>
  );
}

function ActivityTab({ searches, runs, active, canEdit, busy, onCollect }: { searches: SavedSearch[]; runs: Run[]; active: boolean; canEdit: boolean; busy: string | null; onCollect: () => void }) {
  const when = (v: string) => new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  return (
    <div className="mt-5 space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white">
        <h3 className="p-5 pb-3 font-bold text-slate-900">What students are searching for</h3>
        {searches.length === 0 ? <p className="px-5 pb-5 text-sm text-slate-600">No searches yet. Roles appear here after students press Search.</p> : (
          <div className="overflow-x-auto"><table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600"><tr>{["Role", "City", "Times searched", "Last searched"].map((h) => <th key={h} className="px-5 py-2.5 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{searches.map((x) => <tr key={x.search_key} className="border-t border-slate-100"><td className="px-5 py-2.5 font-semibold text-slate-900">{x.role}{x.filters ? <span className="block text-xs font-normal text-slate-500">{x.filters}</span> : null}</td><td className="px-5 py-2.5">{x.city || "All of India"}</td><td className="px-5 py-2.5">{x.times_requested}</td><td className="whitespace-nowrap px-5 py-2.5">{when(x.last_requested_at)}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
          <div><h3 className="font-bold text-slate-900">Portal runs</h3><p className="text-xs text-slate-500">Each search asks each portal once. Test runs from Job portals show here too.</p></div>
          {canEdit && active && <button onClick={onCollect} disabled={busy !== null} className={`${btn} border border-slate-300 bg-white text-slate-700`}>{busy === "collect" ? "Checking…" : "Collect finished results"}</button>}
        </div>
        {active && <p role="status" className="mx-5 mb-3 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-900"><b>Searching the portals now.</b> {runs.filter((r) => r.status === "running").length} running, {runs.filter((r) => r.status === "queued").length}{runs.length >= 40 ? " or more" : ""} waiting.</p>}
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500"><tr>{["When", "Portal", "Role", "Started by", "Status", "Fetched", "New", "Already had", "Dropped", "Note"].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="whitespace-nowrap px-3 py-2">{when(r.created_at)}</td>
                  <td className="px-3 py-2">{PORTAL_LABEL[r.kind] ?? r.kind}</td>
                  <td className="px-3 py-2">{r.keyword}</td>
                  <td className="px-3 py-2">{r.trigger === "search" ? "Student search" : r.trigger === "test" ? "Test run" : r.trigger}</td>
                  <td className={`px-3 py-2 font-semibold ${r.status === "succeeded" ? "text-emerald-600" : r.status === "failed" ? "text-red-600" : "text-amber-600"}`}>{r.status}</td>
                  <td className="px-3 py-2">{r.items_fetched}</td><td className="px-3 py-2">{r.jobs_new}</td><td className="px-3 py-2">{r.jobs_seen}</td><td className="px-3 py-2">{r.jobs_rejected}</td>
                  <td className="max-w-[220px] px-3 py-2 text-red-600">{r.error}</td>
                </tr>
              ))}
              {runs.length === 0 && <tr><td colSpan={10} className="px-3 py-6 text-center text-slate-500">No runs yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
