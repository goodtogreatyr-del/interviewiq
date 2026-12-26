"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Flame, Loader2, Search } from "lucide-react";

export type HotChip = { key: string; label: string; state: "none" | "fresh" | "old"; count: number };
type Phase = "idle" | "checking" | "cached" | "running" | "ready" | "cap" | "failed" | "unavailable" | "error";

const ago = (iso: string | null) => {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 2 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export type HotSuggestion = { label: string; count: number; fetchedAt: string | null; hk: string | null; hq: string; city: string };

// One form for the Hot tab. A domain chip or a typed role, skill or company, plus the city, become the LinkedIn search.
// Experience is read from each post afterwards, because LinkedIn post search has no experience filter.
// keepText: what the blue "Narrow down" box holds (q, exp); a new LinkedIn search keeps it
export default function HotPanel({ chips, activeHk, activeHq, cityText, cityError, activeLabel, fetchedAt, leader, keepText, suggestions }: {
  chips: HotChip[]; activeHk: string | null; activeHq: string | null; cityText: string; cityError: string | null; activeLabel: string | null; fetchedAt: string | null; leader: boolean; keepText: string; suggestions: HotSuggestion[];
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [note, setNote] = useState<string | null>(null);
  const [pickHk, setPickHk] = useState<string | null>(activeHq ? null : activeHk);
  const [custom, setCustom] = useState(activeHq ?? "");
  const [cityBox, setCityBox] = useState(cityText);
  const token = useRef(0);

  const post = useCallback(async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/jobs/hot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data } as { ok: boolean; data: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  }, []);

  const poll = useCallback(async (runId: string, isCurrent: () => boolean) => {
    for (let i = 0; i < 100 && isCurrent(); i += 1) {
      await new Promise((r) => setTimeout(r, 6000));
      if (!isCurrent()) return null;
      const { data } = await post({ runId });
      if (data.state === "ready" || data.state === "failed") return data.state as string;
    }
    return "failed";
  }, [post]);

  // The saved posts show at once. The server then decides: searched recently -> nothing is fetched; searched before ->
  // only posts newer than the last fetch are fetched; never searched -> the last week is fetched.
  async function runSearch(choice?: { hk?: string }) {
    const typed = choice ? "" : custom.trim();
    const hk = choice?.hk ?? pickHk;
    if (typed.length < 2 && !hk) { setPhase("error"); setNote("Pick a domain or type a role, skill or company."); return; }
    const mine = ++token.current;
    const isCurrent = () => token.current === mine;
    const qs = new URLSearchParams({ type: "hot", ...(typed.length >= 2 ? { hq: typed } : { hk: hk! }), ...(cityBox.trim() && { city: cityBox.trim() }) });
    router.push(`/jobs?${qs.toString()}${keepText}`);
    setPhase("checking"); setNote(null);
    const { ok, data } = await post({ ...(typed.length >= 2 ? { hq: typed } : { hk }), city: cityBox.trim() });
    if (!isCurrent()) return;
    if (!ok) { setPhase("error"); setNote(String(data.error ?? "Something went wrong.")); return; }
    if (data.reusedFrom && data.reusedFrom !== data.label) setNote(`Covered by the saved “${data.reusedFrom}” posts.`);
    if (data.state === "cached") { setPhase("cached"); router.refresh(); return; }
    if (data.state === "cap") { setPhase("cap"); setNote(data.scope === "student" ? "You have used today's fresh searches." : "Today's fresh-search limit is used up."); return; }
    if (data.state === "failed") { setPhase("failed"); return; }
    if (data.state === "unavailable") { setPhase("unavailable"); return; }
    if (data.state === "running" && data.runId) {
      setPhase("running");
      const end = await poll(String(data.runId), isCurrent);
      if (!isCurrent()) return;
      setPhase(end === "ready" ? "ready" : "failed");
      router.refresh();
    }
  }

  const banner = (() => {
    if (phase === "checking") return { tone: "slate", text: "Checking saved results…", spin: true };
    if (phase === "running") return { tone: "orange", text: `Fetching fresh LinkedIn posts for “${activeLabel ?? "your search"}”. This takes 1–2 minutes, you can wait here.`, spin: true };
    if (phase === "cached") return { tone: "emerald", text: `Up to date. These posts were saved ${ago(fetchedAt)}, so nothing new was fetched.` };
    if (phase === "ready") return { tone: "emerald", text: "Fresh posts fetched just now." };
    if (phase === "cap") return { tone: "amber", text: `${note ?? "Fresh-search limit reached."} Showing saved posts${fetchedAt ? ` from ${ago(fetchedAt)}` : ""}. New searches open tomorrow.` };
    if (phase === "failed") return { tone: "amber", text: "Could not fetch fresh posts right now. Showing the posts saved so far." };
    if (phase === "unavailable") return { tone: "amber", text: "Live fetching is not switched on yet. Showing saved posts." };
    if (phase === "error") return { tone: "red", text: note ?? "Something went wrong." };
    return null;
  })();
  const tone: Record<string, string> = { slate: "border-slate-200 bg-slate-50 text-slate-700", orange: "border-orange-200 bg-orange-50 text-orange-800", emerald: "border-emerald-200 bg-emerald-50 text-emerald-800", amber: "border-amber-200 bg-amber-50 text-amber-900", red: "border-red-200 bg-red-50 text-red-700" };

  const field = "rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-orange-500";
  return (
    <section className="mt-4 rounded-2xl border border-orange-200 bg-white p-4 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><Flame size={16} className="text-orange-500" /> Find hiring posts on LinkedIn</div>
      </div>
      <p className="mt-2 text-xs font-semibold text-slate-600">Pick one domain, then press Search</p>
      <div className="mt-1.5 flex flex-wrap gap-2 text-xs font-semibold">
        {chips.map((c) => { const on = !custom.trim() && pickHk === c.key; return (
          <button type="button" key={c.key} aria-pressed={on} onClick={() => { setPickHk(c.key); setCustom(""); setPhase("idle"); setNote(null); }} className={`rounded-full border px-3 py-1.5 ${on ? "border-orange-500 bg-orange-500 text-white" : "border-slate-300 text-slate-700 hover:border-orange-300"}`}>
            {c.label}{c.count > 0 && <span className={`ml-1 ${on ? "opacity-80" : "text-slate-400"}`}>{c.count}</span>}
            {c.state === "fresh" && <span title="Saved recently" className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" />}
          </button>); })}
      </div>
      <form className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); void runSearch(); }}>
        <label className="text-xs font-semibold text-slate-600">Or type another domain or role<input value={custom} onChange={(e) => { setCustom(e.target.value); if (e.target.value.trim()) setPickHk(null); }} maxLength={40} placeholder="e.g. customer success, Power BI, HDFC" className={`${field} mt-1 block w-full`} /></label>
        <label className="text-xs font-semibold text-slate-600">City (optional)<input value={cityBox} onChange={(e) => setCityBox(e.target.value)} maxLength={30} placeholder="e.g. Pune" className={`${field} mt-1 block w-full`} /></label>
        <button disabled={phase === "checking" || phase === "running"} className="inline-flex items-center justify-center gap-1.5 self-end rounded-xl bg-orange-500 px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"><Search size={14} /> Search</button>
      </form>
      <p className="mt-2 text-[11px] leading-5 text-slate-500">This box searches LinkedIn: the domain (or what you type) and the city go into the search. A search done recently opens at once; an older one fetches only the posts that are new since then. To filter the posts already found, use “Narrow down” below. Jobs in India only; posts that name no city show as “city not mentioned”.</p>
      {cityError && <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{cityError}</div>}
      {suggestions.length > 0 && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-700">Already searched by students. Opens at once, no new search:</p>
          <div className="mt-2 flex flex-wrap gap-2">{suggestions.map((x) => <Link key={x.label} href={`/jobs?type=hot&${x.hk ? `hk=${x.hk}` : `hq=${encodeURIComponent(x.hq)}`}${x.city ? `&city=${encodeURIComponent(x.city)}` : ""}${keepText}`} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-orange-400">{x.label} <span className="text-slate-400">{x.count} · {ago(x.fetchedAt)}</span></Link>)}</div>
        </div>
      )}
      {banner && (
        <div className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${tone[banner.tone]}`}>
          {"spin" in banner && banner.spin && <Loader2 size={14} className="mt-0.5 shrink-0 animate-spin" />}
          <span>{banner.text}{note && phase !== "cap" && phase !== "error" ? ` ${note}` : ""}</span>
        </div>)}
    </section>
  );
}
