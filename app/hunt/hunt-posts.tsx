"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Play, RefreshCw } from "lucide-react";

export type HuntPost = { id: string; post_url: string; author_name: string | null; author_headline: string | null; body: string | null; tags: string[]; posted_at: string | null; created_at: string };
export type HuntRun = { id: string; query: string | null; status: string; fetched: number; added: number; dropped: number; error: string | null; created_at: string };
export type PlatformSettings = { posts_actor_id: string; posts_input: unknown; posts_queries: string[]; posts_max: number };

const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500";
const ago = (iso: string | null) => {
  if (!iso) return "";
  const d = Math.max(0, Date.now() - new Date(iso).getTime());
  const days = Math.floor(d / 86400000);
  return days < 1 ? "today" : days === 1 ? "yesterday" : days < 30 ? `${days} days ago` : new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

export default function HuntPosts({ posts, isOwner, settings, runs }: { posts: HuntPost[]; isOwner: boolean; settings: PlatformSettings | null; runs: HuntRun[] }) {
  const router = useRouter();
  const [tag, setTag] = useState("All");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const tags = useMemo(() => ["All", ...Array.from(new Set(posts.flatMap((p) => p.tags))).sort()], [posts]);
  const shown = posts.filter((p) => (tag === "All" || p.tags.includes(tag)) && (!q || `${p.body} ${p.author_name} ${p.author_headline}`.toLowerCase().includes(q.toLowerCase())));

  // owner controls
  const [actor, setActor] = useState(settings?.posts_actor_id ?? "");
  const [queries, setQueries] = useState((settings?.posts_queries ?? []).join("\n"));
  const [max, setMax] = useState(String(settings?.posts_max ?? 30));
  const [inputJson, setInputJson] = useState(JSON.stringify(settings?.posts_input ?? {}, null, 2));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const running = runs.some((r) => r.status === "running");

  useEffect(() => {
    if (!isOwner || !running) return;
    const t = setInterval(async () => {
      try { await fetch("/api/hunt/posts/collect", { method: "POST" }); } catch { /* retry on next tick */ }
      router.refresh();
    }, 10000);
    return () => clearInterval(t);
  }, [isOwner, running, router]);

  async function post(url: string, body: unknown) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    return { ok: res.ok, d };
  }
  async function save() {
    setBusy("save"); setMsg(null);
    const r = await post("/api/hunt/posts/settings", { actor, queries: queries.split("\n"), max: Number(max), input: inputJson });
    setMsg({ ok: r.ok, text: r.ok ? "Saved." : r.d.error ?? "Could not save." });
    setBusy(null); if (r.ok) router.refresh();
  }
  async function runOne(query: string) {
    setBusy(query); setMsg(null);
    const r = await post("/api/hunt/posts/run", { query });
    setMsg({ ok: r.ok, text: r.ok ? `Started: "${query}". Results appear here in a minute or two.` : r.d.error ?? "Could not start." });
    setBusy(null); router.refresh();
  }
  async function runAll() {
    for (const query of (settings?.posts_queries ?? [])) { await runOne(query); }
  }

  return (
    <div className="mt-5 space-y-5">
      {isOwner && settings && (
        <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft" open={posts.length === 0}>
          <summary className="cursor-pointer text-sm font-bold text-slate-900">Owner controls: scraper and search phrases</summary>
          <p className="mt-2 text-xs text-slate-500">Runs on your Apify account. Colleges only see the results below. You press Run; nothing runs by itself.</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="block text-xs font-semibold text-slate-600">Apify actor
              <input className={`${input} mt-1`} value={actor} onChange={(e) => setActor(e.target.value)} placeholder="harvestapi/linkedin-post-search" /></label>
            <label className="block text-xs font-semibold text-slate-600">Posts per search phrase
              <input className={`${input} mt-1`} value={max} onChange={(e) => setMax(e.target.value)} inputMode="numeric" /></label>
            <label className="block text-xs font-semibold text-slate-600">Search phrases (one per line)
              <textarea className={`${input} mt-1 h-28`} value={queries} onChange={(e) => setQueries(e.target.value)} /></label>
            <label className="block text-xs font-semibold text-slate-600">Actor input (use {"{{query}}"} and {"{{max_posts}}"})
              <textarea className={`${input} mt-1 h-28 font-mono text-xs`} value={inputJson} onChange={(e) => setInputJson(e.target.value)} /></label>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button onClick={() => void save()} disabled={busy !== null} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{busy === "save" ? "Saving…" : "Save settings"}</button>
            <button onClick={() => void runAll()} disabled={busy !== null || running} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><Play size={14} /> Run all phrases</button>
            {(settings.posts_queries ?? []).map((qq) => (
              <button key={qq} onClick={() => void runOne(qq)} disabled={busy !== null} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50">{busy === qq ? "Starting…" : `Run: ${qq}`}</button>
            ))}
          </div>
          {msg && <div className={`mt-3 text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</div>}
          {runs.length > 0 && (
            <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] text-left text-xs">
              <thead className="text-slate-400"><tr><th className="py-1">Phrase</th><th>Status</th><th>Fetched</th><th>Kept</th><th>Dropped</th><th>When</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{runs.map((r) => (
                <tr key={r.id}><td className="py-1.5 text-slate-700">{r.query}</td>
                  <td className={r.status === "failed" ? "text-red-600" : r.status === "running" ? "text-amber-600" : "text-emerald-700"}>{r.status === "running" ? <span className="inline-flex items-center gap-1"><Loader2 size={11} className="animate-spin" /> running</span> : r.status}{r.error ? ` (${r.error})` : ""}</td>
                  <td>{r.fetched}</td><td>{r.added}</td><td>{r.dropped}</td><td>{ago(r.created_at)}</td></tr>))}</tbody></table></div>
          )}
        </details>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex flex-wrap gap-2">{tags.map((t) => (
            <button key={t} onClick={() => setTag(t)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${tag === t ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 text-slate-600"}`}>{t}</button>))}</div>
          <div className="flex items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search posts" className="w-48 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
            <button onClick={() => router.refresh()} aria-label="Refresh" className="rounded-lg border border-slate-300 p-1.5 text-slate-500"><RefreshCw size={14} /></button>
          </div>
        </div>
        {shown.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">{posts.length === 0 ? "No hiring posts collected yet. They appear here after the platform owner runs the scraper." : "No posts match this filter."}</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((p) => (
              <li key={p.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><div className="font-semibold text-slate-900">{p.author_name ?? "LinkedIn member"}</div>
                    {p.author_headline && <div className="text-xs text-slate-500">{p.author_headline}</div>}</div>
                  <div className="flex flex-wrap items-center gap-1.5">{p.tags.map((t) => <span key={t} className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">{t}</span>)}<span className="text-xs text-slate-400">{ago(p.posted_at ?? p.created_at)}</span></div>
                </div>
                <p className={`mt-2 whitespace-pre-line text-sm text-slate-700 ${open === p.id ? "" : "line-clamp-4"}`}>{p.body}</p>
                <div className="mt-2 flex gap-4 text-xs font-semibold">
                  {(p.body?.length ?? 0) > 280 && <button className="text-slate-500" onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? "Show less" : "Read more"}</button>}
                  <a href={p.post_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-700 hover:underline">View post on LinkedIn <ExternalLink size={11} /></a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
