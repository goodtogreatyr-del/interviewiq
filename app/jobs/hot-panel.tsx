"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Flame, Loader2, RefreshCw, Search } from "lucide-react";

export type HotChip = { key: string; label: string; state: "none" | "fresh" | "old"; count: number };
type Phase = "idle" | "checking" | "cached" | "running" | "ready" | "cap" | "failed" | "unavailable" | "error";

const ago = (iso: string | null) => {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 2 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export default function HotPanel({ chips, activeHk, activeHq, cityText, cityError, activeLabel, fetchedAt, leader }: {
  chips: HotChip[]; activeHk: string | null; activeHq: string | null; cityText: string; cityError: string | null; activeLabel: string | null; fetchedAt: string | null; leader: boolean;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [note, setNote] = useState<string | null>(null);
  const [pickHk, setPickHk] = useState<string | null>(activeHk);
  const [custom, setCustom] = useState(activeHq ?? "");
  const [other, setOther] = useState(Boolean(activeHq));
  const [cityBox, setCityBox] = useState(cityText);
  const [warm, setWarm] = useState<string | null>(null);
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

  // Nothing is fetched when a domain is only picked. The Search button shows the saved posts at once, and
  // the server then decides whether they are fresh enough (nothing new fetched) or a new LinkedIn fetch is needed.
  async function runSearch() {
    const typed = custom.trim();
    const usingOther = other && typed.length >= 2;
    if (!usingOther && !pickHk) { setPhase("error"); setNote("Pick a domain first, then press Search."); return; }
    const mine = ++token.current;
    const isCurrent = () => token.current === mine;
    const cityPart = cityBox.trim() ? `&city=${encodeURIComponent(cityBox.trim())}` : "";
    router.push(`/jobs?type=hot${usingOther ? `&hq=${encodeURIComponent(typed)}` : `&hk=${pickHk}`}${cityPart}`);
    setPhase("checking"); setNote(null);
    const { ok, data } = await post(usingOther ? { hq: typed } : { hk: pickHk });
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

  async function warmAll() {
    if (!window.confirm(`Fetch fresh posts for all ${chips.length} fields now? Fields saved in the last day are skipped, only the rest are fetched.`)) return;
    setWarm("Starting…");
    const runs: string[] = [];
    let skipped = 0;
    let blocked = false;
    for (const c of chips) {
      const { data } = await post({ hk: c.key });
      if (data.state === "running" && data.runId) runs.push(String(data.runId));
      else if (data.state === "cap") { blocked = true; break; }
      else skipped += 1;
    }
    let left = [...runs];
    for (let i = 0; i < 60 && left.length > 0; i += 1) {
      setWarm(`Fetching… ${runs.length - left.length} of ${runs.length} done`);
      await new Promise((r) => setTimeout(r, 7000));
      const next: string[] = [];
      for (const id of left) { const { data } = await post({ runId: id }); if (data.state === "running") next.push(id); }
      left = next;
    }
    setWarm(`Done. ${runs.length} fetched, ${skipped} already fresh${blocked ? ", stopped at today's limit" : ""}.`);
    router.refresh();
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

  return (
    <section className="mt-4 rounded-2xl border border-orange-200 bg-white p-4 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><Flame size={16} className="text-orange-500" /> Which domain are you looking for a job in?</div>
        {leader && <button onClick={() => void warmAll()} disabled={warm !== null && !warm.startsWith("Done")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 disabled:opacity-60"><RefreshCw size={12} /> {warm ?? "Refresh all fields"}</button>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
        <Link href={`/jobs?type=hot${cityText ? `&city=${encodeURIComponent(cityText)}` : ""}`} className={`rounded-full border px-3 py-1.5 ${!activeHk && !activeHq ? "border-orange-500 bg-orange-500 text-white" : "border-slate-300 text-slate-600"}`}>All hot posts</Link>
        {chips.map((c) => (
          <button type="button" key={c.key} onClick={() => { setPickHk(c.key); setOther(false); }} className={`rounded-full border px-3 py-1.5 ${!other && pickHk === c.key ? "border-orange-500 bg-orange-500 text-white" : "border-slate-300 text-slate-700 hover:border-orange-300"}`}>
            {c.label}{c.count > 0 && <span className={`ml-1 ${!other && pickHk === c.key ? "opacity-80" : "text-slate-400"}`}>{c.count}</span>}
            {c.state === "fresh" && <span title="Saved recently" className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" />}
          </button>))}
        <button type="button" onClick={() => setOther((v) => !v)} className={`rounded-full border px-3 py-1.5 ${other ? "border-orange-500 bg-orange-500 text-white" : "border-dashed border-slate-400 text-slate-700"}`}>Other…</button>
      </div>
      <form className="mt-3 grid gap-2 sm:grid-cols-[1fr_16rem_auto]" onSubmit={(e) => { e.preventDefault(); void runSearch(); }}>
        {other ? <input value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={40} placeholder="Type another domain, e.g. customer success" className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-orange-500" /> : <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">{pickHk ? <>Domain: <b>{chips.find((c) => c.key === pickHk)?.label}</b></> : "Step 1: pick a domain above"}</div>}
        <input value={cityBox} onChange={(e) => setCityBox(e.target.value)} maxLength={30} placeholder="City in India (optional)" className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-orange-500" />
        <button disabled={phase === "checking" || phase === "running"} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"><Search size={14} /> Search</button>
      </form>
      <p className="mt-2 text-[11px] font-medium text-slate-500">Jobs are from India only. {cityText && !cityError ? <>Posts that name <b>{cityText}</b> come first, then India posts that name no city.</> : "Most hiring posts do not name a city, so those show as “city not mentioned”. A city only sorts and narrows the saved posts, it does not start a new search."}</p>
      {cityError && <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{cityError}</div>}
      {banner && (
        <div className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${tone[banner.tone]}`}>
          {"spin" in banner && banner.spin && <Loader2 size={14} className="mt-0.5 shrink-0 animate-spin" />}
          <span>{banner.text}{note && phase !== "cap" && phase !== "error" ? ` ${note}` : ""}</span>
        </div>)}
    </section>
  );
}
