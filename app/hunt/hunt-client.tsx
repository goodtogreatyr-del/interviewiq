"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import HuntPosts, { type HuntPost, type HuntRun, type PlatformSettings } from "./hunt-posts";
import HuntStartups, { type Hirer, type Startup } from "./hunt-startups";
import { BadgeCheck, Download, ExternalLink, KeyRound, Linkedin, Loader2, Mail, Phone, Search, Sparkles } from "lucide-react";

export type SavedContact = {
  id: string; apollo_person_id: string; full_name: string | null; title: string | null; company: string | null;
  linkedin_url: string | null; email: string | null; phone: string | null; phone_status: string; phone_request_id: string | null;
  ai_score: number | null; ai_note: string | null; ai_draft: string | null; created_at: string;
};
type Person = { id: string; name: string; title: string; company: string; hasEmail: boolean; hasPhone: boolean; revealed: boolean; phoneDone: boolean; email: string | null; phone: string | null };

const SIZES: Array<[string, string]> = [
  ["1,10", "1–10"], ["11,20", "11–20"], ["21,50", "21–50"], ["51,100", "51–100"], ["101,200", "101–200"], ["201,500", "201–500"],
  ["501,1000", "501–1,000"], ["1001,2000", "1,001–2,000"], ["2001,5000", "2,001–5,000"], ["5001,10000", "5,001–10,000"], ["10001,100000", "10,001+"],
];
const SENIORITY: Array<[string, string]> = [["c_suite", "C-suite"], ["vp", "VP"], ["head", "Head"], ["director", "Director"], ["manager", "Manager"], ["senior", "Senior"], ["owner", "Owner"], ["founder", "Founder"]];
const COST_EMAIL = 1;
const COST_PHONE = 8;

const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-semibold transition ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-600 hover:border-indigo-300"}`;
const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500";

export default function HuntClient({ isLeader, hasKey, keyHint, initialSaved, posts, startups, hirers, isOwner, platform, runs }: { isLeader: boolean; hasKey: boolean; keyHint: string | null; initialSaved: SavedContact[]; posts: HuntPost[]; startups: Startup[]; hirers: Hirer[]; isOwner: boolean; platform: PlatformSettings | null; runs: HuntRun[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"find" | "saved" | "settings" | "posts" | "startups">(hasKey ? "find" : isLeader ? "settings" : "find");
  const [saved, setSaved] = useState(initialSaved);
  useEffect(() => setSaved(initialSaved), [initialSaved]);

  // filters
  const [titles, setTitles] = useState("CHRO, HR Head");
  const [seniorities, setSeniorities] = useState<string[]>([]);
  const [sizes, setSizes] = useState<string[]>([]);
  const [locations, setLocations] = useState("India");
  const [hiring, setHiring] = useState("");
  const [keywords, setKeywords] = useState("");
  const [company, setCompany] = useState("");
  const [domain, setDomain] = useState("");
  const [autoRun, setAutoRun] = useState(0);

  const [people, setPeople] = useState<Person[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [wantEmail, setWantEmail] = useState(true);
  const [wantPhone, setWantPhone] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function search(p = 1) {
    setSearching(true); setError(null); setNote(null);
    try {
      const res = await fetch("/api/hunt/search", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titles: csv(titles), seniorities, sizes, locations: csv(locations), hiringFor: csv(hiring), keywords, company, domains: domain ? [domain] : [], page: p }),
      });
      const data = await res.json();
      setSearched(true);
      if (!res.ok) { setError(data.error ?? "Search failed."); setPeople([]); return; }
      setPeople(data.people); setTotal(data.total); setPage(p); setPicked(new Set());
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    } catch { setError("Network problem. Please try again."); } finally { setSearching(false); }
  }

  useEffect(() => { if (autoRun > 0) void search(1); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun]);
  function findContactsAt(d: string) {
    setTitles("Founder, Co-Founder, CEO, CHRO, HR Head, Talent Acquisition Head");
    setSeniorities([]); setSizes([]); setHiring(""); setKeywords(""); setCompany(""); setDomain(d);
    setTab("find"); setPeople([]); setAutoRun((n) => n + 1);
  }

  function findHrAt(company: string) {
    setTitles("CHRO, HR Head, Talent Acquisition Head, HR Manager, Campus Hiring");
    setSeniorities([]); setSizes([]); setHiring(""); setDomain(""); setKeywords(""); setCompany(company);
    setTab("find"); setPeople([]); setAutoRun((n) => n + 1);
  }

  const pickable = people.filter((p) => !p.revealed);
  const chosen = people.filter((p) => picked.has(p.id));
  const phoneCount = chosen.filter((p) => p.hasPhone).length;
  const estimate = chosen.length * COST_EMAIL + (wantPhone ? phoneCount * COST_PHONE : 0);
  const nothingTicked = !wantEmail && !wantPhone;

  // phone polling
  const polling = useRef<Set<string>>(new Set());
  const pollPhones = useCallback(async (requestId: string) => {
    if (polling.current.has(requestId)) return;
    polling.current.add(requestId);
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      try {
        const d = await (await fetch("/api/hunt/phones", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId }) })).json();
        if (d.pending) continue;
        break;
      } catch { break; }
    }
    polling.current.delete(requestId);
    router.refresh();
  }, [router]);
  useEffect(() => {
    const ids = new Set(saved.filter((s) => s.phone_status === "pending" && s.phone_request_id).map((s) => s.phone_request_id as string));
    ids.forEach((id) => void pollPhones(id));
  }, [saved, pollPhones]);

  async function reveal() {
    if (!chosen.length) return;
    setRevealing(true); setError(null); setNote(null);
    let ok = 0;
    try {
      for (let i = 0; i < chosen.length; i += 10) {
        const batch = chosen.slice(i, i + 10);
        const res = await fetch("/api/hunt/reveal", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ people: batch.map((p) => ({ id: p.id, name: p.name, title: p.title, company: p.company })), phone: wantPhone, email: wantEmail }),
        });
        const d = await res.json();
        if (!res.ok) { setError(d.error ?? "Reveal failed."); break; }
        ok += d.revealed ?? 0;
        const byId = new Map<string, { email: string | null; phone: string | null }>((d.contacts ?? []).map((c: { id: string; email: string | null; phone: string | null }) => [c.id, c]));
        setPeople((cur) => cur.map((p) => (byId.has(p.id) ? { ...p, revealed: true, email: byId.get(p.id)!.email, phone: byId.get(p.id)!.phone } : p)));
        if (d.requestId) void pollPhones(d.requestId);
      }
      if (ok) setNote(`${ok} contact(s) revealed and saved. See the Saved contacts tab.`);
      setPicked(new Set());
    } catch { setError("Network problem while revealing. Check Saved contacts before retrying."); }
    finally { setRevealing(false); router.refresh(); }
  }

  // AI ranking
  const [ranking, setRanking] = useState(false);
  const [focus, setFocus] = useState("");
  async function rank() {
    setRanking(true); setError(null); setNote(null);
    try {
      for (let i = 0; i < 6; i++) {
        const d = await (await fetch("/api/hunt/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ focus }) })).json();
        if (d.error) { setError(d.error); break; }
        if (!d.done) break;
      }
      router.refresh();
    } catch { setError("The AI step failed. Try again."); } finally { setRanking(false); }
  }

  // key settings
  const [keyInput, setKeyInput] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  async function saveKey(clear = false) {
    setKeyBusy(true); setError(null); setNote(null);
    try {
      const res = await fetch("/api/hunt/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(clear ? { clear: true } : { key: keyInput }) });
      const d = await res.json();
      if (!res.ok) { setError(d.error ?? "Could not save."); return; }
      setKeyInput(""); setNote(clear ? "Key removed." : d.warning ? `Key saved. Note: ${d.warning}` : "Key saved safely (encrypted).");
      router.refresh();
      setTimeout(() => window.location.reload(), 900);
    } catch { setError("Network problem."); } finally { setKeyBusy(false); }
  }

  const [open, setOpen] = useState<string | null>(null);
  const savedWithAi = useMemo(() => saved.some((s) => s.ai_score !== null), [saved]);

  const tabs: Array<[typeof tab, string]> = [["find", "Find HR contacts"], ["saved", `Saved contacts (${saved.length})`], ["posts", "Hiring posts"], ["startups", "Companies to approach"], ...(isLeader ? ([["settings", "Settings"]] as Array<[typeof tab, string]>) : [])];

  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-2">
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? "bg-indigo-600 text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-indigo-700 hover:ring-indigo-300"}`}>{label}</button>
        ))}
      </div>

      {error && tab !== "find" && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {note && <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{note}</div>}

      {tab === "find" && (
        <div className="mt-5 space-y-5">
          {!hasKey ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
              Apollo key is not added yet. {isLeader ? "Open the Settings tab and paste your college's Apollo key." : "Ask your college admin to add the Apollo key in Settings."}
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-500"><b className="text-slate-700">Searching is free.</b> Apollo credits are used only when you click Reveal, and people already revealed are never charged again.</div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="block text-xs font-semibold text-slate-600">Job title (separate with commas) *
                    <input className={`${input} mt-1`} value={titles} onChange={(e) => setTitles(e.target.value)} placeholder="CHRO, HR Head, Talent Acquisition Head" /></label>
                  <label className="block text-xs font-semibold text-slate-600">Company name (optional)
                    <input className={`${input} mt-1`} value={company} onChange={(e) => setCompany(e.target.value)} placeholder="For example: JIMS, HDFC Bank, Infosys" /></label>
                  <label className="block text-xs font-semibold text-slate-600">Location of the person
                    <input className={`${input} mt-1`} value={locations} onChange={(e) => setLocations(e.target.value)} placeholder="India, Delhi, Mumbai" /></label>
                  <label className="block text-xs font-semibold text-slate-600">Keywords (optional)
                    <input className={`${input} mt-1`} value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="banking, FMCG" /></label>
                  <label className="block text-xs font-semibold text-slate-600 md:col-span-2">Companies hiring now for these roles (optional)
                    <input className={`${input} mt-1`} value={hiring} onChange={(e) => setHiring(e.target.value)} placeholder="Roles, not company names: Management Trainee, Graduate Engineer Trainee" />
                    <span className="mt-1 block font-normal text-slate-400">Shows people only at companies that have open jobs for these roles right now.</span></label>
                </div>
                {domain && <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">Only people at {domain} <button type="button" onClick={() => setDomain("")} aria-label="Clear company">✕</button></div>}
                <div className="mt-4"><div className="text-xs font-semibold text-slate-600">Seniority</div>
                  <div className="mt-2 flex flex-wrap gap-2">{SENIORITY.map(([v, l]) => <button key={v} type="button" className={chip(seniorities.includes(v))} onClick={() => setSeniorities((c) => (c.includes(v) ? c.filter((x) => x !== v) : [...c, v]))}>{l}</button>)}</div></div>
                <div className="mt-4"><div className="text-xs font-semibold text-slate-600">Company size (employees)</div>
                  <div className="mt-2 flex flex-wrap gap-2">{SIZES.map(([v, l]) => <button key={v} type="button" className={chip(sizes.includes(v))} onClick={() => setSizes((c) => (c.includes(v) ? c.filter((x) => x !== v) : [...c, v]))}>{l}</button>)}</div></div>
                <button onClick={() => void search(1)} disabled={searching} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-60">
                  {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} {searching ? "Searching…" : "Search (free)"}
                </button>
                {error && <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
                {searched && !searching && !error && people.length === 0 && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">No people matched these filters. Try fewer filters, for example remove Keywords, or use “India” instead of one city.</div>
                )}
              </div>

              {people.length > 0 && (
                <div ref={resultsRef} className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white shadow-soft">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3 text-sm">
                    <div><b>{total.toLocaleString("en-IN")}</b> people match. Showing page {page}.</div>
                    <div className="flex gap-2">
                      <button disabled={page <= 1 || searching} onClick={() => void search(page - 1)} className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold disabled:opacity-40">Previous</button>
                      <button disabled={searching || people.length < 5} onClick={() => void search(page + 1)} className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold disabled:opacity-40">Next</button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>
                        <th className="w-10 px-4 py-2"><input type="checkbox" aria-label="Select all" checked={pickable.length > 0 && pickable.every((p) => picked.has(p.id))} onChange={(e) => setPicked(e.target.checked ? new Set(pickable.map((p) => p.id)) : new Set())} /></th>
                        <th className="px-2 py-2">Name</th><th className="px-2 py-2">Title</th><th className="px-2 py-2">Company</th><th className="px-2 py-2">Has</th><th className="px-2 py-2">Status</th></tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {people.map((p) => (
                          <tr key={p.id} className={p.revealed ? "bg-emerald-50/40" : ""}>
                            <td className="px-4 py-2"><input type="checkbox" disabled={p.revealed} checked={picked.has(p.id)} onChange={(e) => setPicked((c) => { const n = new Set(c); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} aria-label={`Select ${p.name}`} /></td>
                            <td className="px-2 py-2 font-semibold text-slate-900">{p.name}</td>
                            <td className="px-2 py-2 text-slate-600">{p.title}</td>
                            <td className="px-2 py-2 text-slate-600">{p.company}</td>
                            <td className="px-2 py-2"><span className="inline-flex gap-2 text-slate-400"><Mail size={15} className={p.hasEmail ? "text-emerald-600" : ""} /><Phone size={15} className={p.hasPhone ? "text-emerald-600" : ""} /></span></td>
                            <td className="px-2 py-2 text-xs">{p.revealed ? <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><BadgeCheck size={14} /> Saved{p.email ? ` · ${p.email}` : ""}</span> : <span className="text-slate-400">Not revealed</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t border-slate-200 bg-slate-50 px-5 py-4">
                    <div className="text-sm">
                      <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-700">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={wantEmail} onChange={(e) => setWantEmail(e.target.checked)} /> Email + LinkedIn link ({COST_EMAIL} credit each)</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={wantPhone} onChange={(e) => setWantPhone(e.target.checked)} /> Mobile phone (+{COST_PHONE} credits each)</label>
                      </div>
                      {error && <div className="mt-1 text-xs font-semibold text-red-600">{error}</div>}
                      {note && <div className="mt-1 text-xs font-semibold text-emerald-700">{note}</div>}
                      <div className={`mt-1 text-xs ${nothingTicked ? "font-bold text-red-600" : "text-slate-500"}`}>
                        {nothingTicked ? "Tick at least one option." : chosen.length === 0 ? "Tick the people you want, then reveal." : `${chosen.length} selected → up to ${estimate} Apollo credits.`}
                      </div>
                    </div>
                    <button onClick={() => void reveal()} disabled={!chosen.length || revealing || nothingTicked} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                      {revealing && <Loader2 size={16} className="animate-spin" />} Reveal {chosen.length || ""} contact{chosen.length === 1 ? "" : "s"}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "saved" && (
        <div className="mt-5 rounded-2xl border border-slate-200 bg-white shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="text-sm text-slate-600">{saved.length} saved contact{saved.length === 1 ? "" : "s"} · visible only to your college</div>
            <div className="flex flex-wrap items-center gap-2">
              <input className="w-56 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="What roles do you place? (optional)" />
              <button onClick={() => void rank()} disabled={ranking || !saved.length} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-50">
                {ranking ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Rank & draft outreach (AI)
              </button>
              <a href="/api/hunt/export" className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700"><Download size={14} /> Excel</a>
            </div>
          </div>
          {saved.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">Nothing saved yet. Search, tick people and click Reveal.</div> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2">Name</th><th className="px-2 py-2">Title · Company</th><th className="px-2 py-2">Email</th><th className="px-2 py-2">Phone</th><th className="px-2 py-2">LinkedIn</th>{savedWithAi && <th className="px-2 py-2">Fit</th>}</tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {saved.map((s) => (
                    <FragmentRow key={s.id} s={s} withAi={savedWithAi} open={open === s.id} toggle={() => setOpen(open === s.id ? null : s.id)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "posts" && <HuntPosts posts={posts} isOwner={isOwner} settings={platform} runs={runs} />}
      {/* kept mounted (only hidden) so a running search and its progress survive switching tabs */}
      <div className={tab === "startups" ? "" : "hidden"}><HuntStartups startups={startups} posts={posts} hirers={hirers} isOwner={isOwner} onFindContacts={findContactsAt} onFindHr={findHrAt} /></div>

      {tab === "settings" && isLeader && (
        <div className="mt-5 max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-soft">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><KeyRound size={16} /> Apollo API key for your college</div>
          <p className="mt-2 text-sm text-slate-500">Credits are used from your college's own Apollo account. The key is encrypted before it is stored and is never shown again. Create it in Apollo → Settings → Integrations → API, with access to People Search and People Enrichment (or tick “Set as master key”).</p>
          <div className="mt-3 text-sm">{hasKey ? <span className="font-semibold text-emerald-700">A key is saved (ending {keyHint ?? "••••"}).</span> : <span className="font-semibold text-amber-700">No key saved yet.</span>}</div>
          <input type="password" autoComplete="off" className={`${input} mt-4`} value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder={hasKey ? "Paste a new key to replace the saved one" : "Paste Apollo API key"} />
          <div className="mt-3 flex gap-2">
            <button onClick={() => void saveKey(false)} disabled={keyBusy || keyInput.trim().length < 12} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{keyBusy ? "Checking…" : "Save key"}</button>
            {hasKey && <button onClick={() => void saveKey(true)} disabled={keyBusy} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Remove key</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function FragmentRow({ s, withAi, open, toggle }: { s: SavedContact; withAi: boolean; open: boolean; toggle: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <tr className="align-top">
        <td className="px-4 py-2 font-semibold text-slate-900">{s.full_name ?? "—"}</td>
        <td className="px-2 py-2 text-slate-600">{s.title}<div className="text-xs text-slate-400">{s.company}</div></td>
        <td className="px-2 py-2">{s.email ? <a className="text-indigo-600 hover:underline" href={`mailto:${s.email}`}>{s.email}</a> : <span className="text-slate-400">—</span>}</td>
        <td className="px-2 py-2 text-slate-700">{s.phone ?? (s.phone_status === "pending" ? <span className="inline-flex items-center gap-1 text-xs text-amber-600"><Loader2 size={12} className="animate-spin" /> fetching…</span> : <span className="text-slate-400">{s.phone_status === "not_found" ? "Not found" : "—"}</span>)}</td>
        <td className="px-2 py-2">{s.linkedin_url ? <a href={s.linkedin_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-700 hover:underline"><Linkedin size={14} /> Profile <ExternalLink size={11} /></a> : <span className="text-slate-400">—</span>}</td>
        {withAi && <td className="px-2 py-2">{s.ai_score !== null ? <button onClick={toggle} className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${s.ai_score >= 8 ? "bg-emerald-100 text-emerald-700" : s.ai_score >= 5 ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{s.ai_score}/10 {open ? "▲" : "▼"}</button> : <span className="text-slate-300">—</span>}</td>}
      </tr>
      {open && s.ai_score !== null && (
        <tr className="bg-violet-50/50"><td colSpan={6} className="px-4 py-3 text-sm">
          <div className="text-slate-700"><b>Why:</b> {s.ai_note}</div>
          <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-white p-3 font-sans text-xs text-slate-700 ring-1 ring-slate-200">{s.ai_draft}</pre>
          <div className="mt-2 flex gap-3 text-xs font-semibold">
            <button className="text-indigo-600" onClick={() => { void navigator.clipboard.writeText(s.ai_draft ?? ""); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy draft"}</button>
            {s.email && <a className="text-indigo-600" href={`mailto:${s.email}?subject=${encodeURIComponent((s.ai_draft ?? "").match(/Subject:\s*(.*)/i)?.[1] ?? "Campus hiring partnership")}&body=${encodeURIComponent((s.ai_draft ?? "").replace(/^Subject:.*\n?/i, "").trim())}`}>Open in email</a>}
          </div>
        </td></tr>
      )}
    </>
  );
}

