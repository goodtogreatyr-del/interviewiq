"use client";

import { useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, Plus, Sparkles } from "lucide-react";
import { skillList, type ResumeContent } from "@/lib/resume/content";

type Suggestion = { keyword: string; evidence: string; reason: string; before: string; after: string };
type Result = { suggestions: Suggestion[]; notShown: string[]; nothing?: boolean };

// The same resume, with only the keywords it can honestly carry. The AI proposes, code checks the proof is in the
// resume, the student ticks, and only then is anything changed.
export function withKeywords(c: ResumeContent, picked: Suggestion[], extra: string[]): ResumeContent {
  const swap = (points: string) => points.split("\n").map((p) => { const s = picked.find((x) => x.before && p.replace(/^[\s•*–-]+/, "").trim() === x.before); return s ? s.after : p; }).join("\n");
  const skills = skillList(c.skills);
  for (const k of [...picked.map((p) => p.keyword), ...extra]) if (!skills.some((s) => s.toLowerCase() === k.toLowerCase())) skills.push(k);
  return { ...c, skills: skills.join(", ").slice(0, 700), experience: c.experience.map((w) => ({ ...w, points: swap(w.points) })), projects: c.projects.map((w) => ({ ...w, points: swap(w.points) })) };
}

export default function KeywordCheck({ resumeId, jobId, content, forWhat, onApply, beforeCheck }: { resumeId: string; jobId?: string; content: ResumeContent; forWhat: string; onApply: (next: ResumeContent) => Promise<boolean>; beforeCheck?: () => Promise<unknown> }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "saving" | "saved">("idle");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [manual, setManual] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const [added, setAdded] = useState(0);

  async function check() {
    setState("busy"); setError("");
    if (beforeCheck) await beforeCheck();
    try {
      const res = await fetch("/api/resumes/keywords", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resume: resumeId, job: jobId }) });
      const d = await res.json();
      if (!res.ok) { setError(d.error ?? "It did not work. Please try again."); if (Array.isArray(d.missing)) setResult({ suggestions: [], notShown: d.missing }); setState(d.missing ? "done" : "idle"); return; }
      setResult(d as Result); setManual([]); setOff([]); setState("done");
    } catch { setError("The connection was lost. Please try again."); setState("idle"); }
  }
  async function save() {
    if (!result) return;
    const picked = result.suggestions.filter((s) => !off.includes(s.keyword));
    setState("saving");
    const ok = await onApply(withKeywords(content, picked, manual));
    if (ok) { setAdded(picked.length + manual.length); setState("saved"); } else { setError("It could not be saved. Please try again."); setState("done"); }
  }

  const box = "rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-sm leading-6 text-slate-800";
  if (state === "idle" || state === "busy") return (
    <div className={box}>
      <p className="font-semibold text-slate-900">Check missing keywords for {forWhat}</p>
      <p className="text-xs text-slate-600">AI looks at the keywords your resume does not have and suggests only those your resume already proves. Nothing changes until you tick and save. Uses 1 AI rewrite.</p>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
      <button type="button" disabled={state === "busy"} onClick={() => void check()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-70">{state === "busy" ? <><Loader2 size={14} className="animate-spin" /> Checking, about 20 seconds</> : <><Sparkles size={14} /> Check missing keywords</>}</button>
    </div>
  );
  if (state === "saved") return <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800"><CheckCircle2 size={17} /> {added ? `Saved. ${added} ${added === 1 ? "keyword" : "keywords"} added to this resume.` : "Nothing was changed."}</p>;
  if (!result) return null;
  if (result.nothing) return <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800"><CheckCircle2 size={17} /> Your resume already has every keyword {forWhat} asks for.</p>;
  const picked = result.suggestions.filter((s) => !off.includes(s.keyword)).length + manual.length;
  return (
    <div className={box}>
      {error && <p role="alert" className="mb-2 text-sm font-semibold text-red-700">{error}</p>}
      {result.suggestions.length > 0 ? <>
        <p className="font-semibold text-slate-900">These fit, because your resume already shows them</p>
        <ul className="mt-2 space-y-2">{result.suggestions.map((s) => { const on = !off.includes(s.keyword); return (
          <li key={s.keyword} className="rounded-lg border border-slate-200 bg-white p-3">
            <label className="flex cursor-pointer items-start gap-2"><input type="checkbox" checked={on} onChange={() => setOff(on ? [...off, s.keyword] : off.filter((x) => x !== s.keyword))} className="mt-1 accent-indigo-600" />
              <span><b>{s.keyword}</b> <span className="text-slate-600">{s.reason}</span><span className="block text-xs text-slate-500">Proof in your resume: “{s.evidence}”</span></span></label>
            {s.before && <p className="mt-2 grid gap-1 pl-6 text-xs md:grid-cols-[1fr_16px_1fr] md:gap-3"><span className="text-slate-500">{s.before}</span><ArrowRight size={14} className="hidden self-center text-slate-400 md:block" /><span className="text-slate-900">{s.after}</span></p>}
            {!s.before && <p className="mt-1 pl-6 text-xs text-slate-500">Goes into your skills.</p>}
          </li>
        ); })}</ul>
      </> : <p className="font-semibold text-slate-900">None of the missing keywords is proven by your resume, so nothing is suggested.</p>}
      {result.notShown.length > 0 && <div className="mt-3">
        <p className="text-xs text-slate-600">Not added, because your resume does not show them. Tap one only if you really know it and can explain it in an interview:</p>
        <div className="mt-2 flex flex-wrap gap-2">{result.notShown.map((k) => { const on = manual.includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => setManual(on ? manual.filter((x) => x !== k) : [...manual, k])} className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{on ? <CheckCircle2 size={12} /> : <Plus size={12} />} {k}</button>; })}</div>
      </div>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={state === "saving" || picked === 0} onClick={() => void save()} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{state === "saving" ? "Saving…" : picked ? `Add ${picked} and save this resume` : "Tick something to add"}</button>
        <button type="button" onClick={() => setState("saved")} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white">Leave the resume as it is</button>
      </div>
    </div>
  );
}
