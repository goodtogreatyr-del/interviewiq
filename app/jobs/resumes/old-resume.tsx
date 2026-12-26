"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, FileUp, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import RolePicker from "./role-picker";
import { linesOf, sameRole, skillList, type ResumeContent } from "@/lib/resume/content";
import { subjectsFor } from "@/lib/resume/coursework";

export type Made = { role: string; content: ResumeContent; numbers: string[]; found: string[]; missing: string[]; jobs: number; changes: Array<{ before: string; after: string }> };
type Mine = { id: string; role: string };
const field = "mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

// Old resume in, ATS-friendly resume out. The student sees every change and saves it only if it is right.
// With `copyFrom` it starts at once: a saved resume is rewritten for the new role (used by "Copy for another role").
// With `job` the saved resume is tailored to that one job post and saved as its own resume, named after the job.
// fixedRole: the role was chosen before, so no role picker. ways: which kinds of old resume to offer.
// An AI result that is not saved yet is kept on this device, so the student can come back to it.
export const draftKey = (studentId: string) => `resume-ai-draft-${studentId}`;
export type Draft = { made: Made; at: string };
export function readDraft(studentId: string): Draft | null {
  try { const v = JSON.parse(localStorage.getItem(draftKey(studentId)) ?? "null"); return v && v.made?.content ? (v as Draft) : null; } catch { return null; }
}
const dropDraft = (studentId: string) => { try { localStorage.removeItem(draftKey(studentId)); } catch { /* storage off */ } };
// "Handled X" and "Handled X." are the same point: such pairs are not shown as changes
const alike = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9%]+/g, "") === b.toLowerCase().replace(/[^a-z0-9%]+/g, "");

export default function OldResume({ mine, recent, studentId, collegeId, startRole, tail, onClose, copyFrom, onPlainCopy, job, fixedRole, ways, initialMade }: { mine: Mine[]; recent: string[]; studentId: string; collegeId: string; startRole: string; tail: string; onClose: () => void; copyFrom?: string; onPlainCopy?: () => void; job?: { id: string; label: string; kind?: "campus" }; fixedRole?: boolean; ways?: Array<"file" | "text" | "saved">; initialMade?: Made }) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [role, setRole] = useState(startRole);
  const [way, setWay] = useState<"file" | "text" | "saved">(copyFrom ? "saved" : "file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(copyFrom ?? mine[0]?.id ?? "");
  const [busy, setBusy] = useState<"make" | "save" | null>(null);
  const [error, setError] = useState("");
  const [made, setMade] = useState<Made | null>(initialMade ?? null);
  const [known, setKnown] = useState<string[]>([]);
  const [studied, setStudied] = useState<string[]>([]);
  const started = useRef(false);
  const [quota, setQuota] = useState<{ limit: number; left: number; next_at: string | null } | null>(null);
  useEffect(() => { void createClient().rpc("resume_ai_status").then(({ data }) => { if (data) setQuota(data as { limit: number; left: number; next_at: string | null }); }); }, [made, error]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (copyFrom && !started.current) { started.current = true; void make(); } }, []);

  function pick(f: File | undefined) {
    if (!f) return;
    if (!/\.(pdf|docx)$/i.test(f.name)) { setError("Choose a PDF or a Word file (.docx)."); return; }
    if (f.size > 4 * 1024 * 1024) { setError("The file is larger than 4 MB. Save a smaller PDF and try again."); return; }
    setError(""); setFile(f);
  }
  async function make() {
    if (role.trim().length < 2) { setError("Write the role first, for example Marketing Executive."); return; }
    if (way === "file" && !file) { setError("Choose your old resume file first."); return; }
    if (way === "text" && text.trim().length < 80) { setError("Paste the full text of your old resume."); return; }
    setBusy("make"); setError("");
    const form = new FormData();
    form.set("role", role.trim());
    if (studied.length) form.set("subjects", studied.join(", "));
    if (job) form.set(job.kind === "campus" ? "campus" : "job", job.id);
    if (way === "file") form.set("file", file!); else if (way === "text") form.set("text", text); else form.set("resume", saved);
    try {
      const res = await fetch("/api/resumes/import", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "It did not work. Please try again."); else { setMade(data as Made); setKnown([]); try { localStorage.setItem(draftKey(studentId), JSON.stringify({ made: data, at: new Date().toISOString() })); } catch { /* storage off */ } }
    } catch { setError("The connection was lost. Please try again."); }
    setBusy(null);
  }
  const same = made ? mine.find((r) => sameRole(r.role, made.role)) : undefined;
  async function save() {
    if (!made) return;
    setBusy("save"); setError("");
    const content = { ...made.content, skills: [...skillList(made.content.skills), ...known].join(", ") };
    const db = createClient().from("student_resumes");
    const { data, error: failed } = same ? await db.update({ content }).eq("id", same.id).select("id").single() : await db.insert({ student_id: studentId, college_id: collegeId, target_role: made.role, content, ...(job?.kind === "campus" && { origin: "campus", campus_job_id: job.id }) }).select("id").single();
    if (failed || !data) { setBusy(null); setError(failed?.message.includes("up to 12") ? failed.message : "The resume could not be saved. Please try again."); return; }
    dropDraft(studentId);
    router.push(`/jobs/resumes/${data.id}${tail}`);
  }

  return (
    <section aria-labelledby="old-title" className="rounded-2xl border-2 border-indigo-300 bg-white p-4 md:p-6">
      <div className="flex items-start justify-between gap-3"><h2 id="old-title" className="text-lg font-bold text-slate-900">{made ? `Your new ${made.role} resume` : job ? `Tailor my resume for ${job.label}` : copyFrom ? `Rewrite for ${role}` : "Change my old resume"}</h2><button type="button" onClick={onClose} aria-label="Close" className="-m-1 rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X size={20} /></button></div>

      {!made ? (
        <form onSubmit={(e) => { e.preventDefault(); void make(); }}>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Give us your old resume and the role you want. We rewrite it in a simple format that resume software can read, with the words employers use for that role.</p>
          {!job && !fixedRole && <RolePicker recent={recent} value={role} onChange={setRole} />}

          <fieldset className="mt-6"><legend className="text-sm font-semibold text-slate-700">Your old resume</legend>
            <div className="mt-2 flex flex-wrap gap-2">{([["file", "Upload a file"], ["text", "Paste the text"], ...(mine.length ? [["saved", "Use one saved here"]] : [])] as Array<["file" | "text" | "saved", string]>).filter(([id]) => !ways || ways.includes(id)).map(([id, name]) => <button key={id} type="button" aria-pressed={way === id} onClick={() => { setWay(id); setError(""); }} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${way === id ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 text-slate-700"}`}>{name}</button>)}</div>
            {way === "file" && (
              <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }} className="mt-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                <input ref={picker} type="file" accept=".pdf,.docx" className="sr-only" tabIndex={-1} aria-label="Old resume file" onChange={(e) => pick(e.target.files?.[0])} />
                <FileUp size={26} className="mx-auto text-indigo-600" />
                {file ? <p className="mt-2 break-all text-sm font-semibold text-slate-900">{file.name}</p> : <p className="mt-2 text-sm text-slate-600">Drop the file here, or choose it from your phone or computer.</p>}
                <button type="button" onClick={() => picker.current?.click()} className="mt-3 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">{file ? "Choose another file" : "Choose file"}</button>
                <p className="mt-2 text-xs text-slate-500">PDF or Word (.docx), up to 4 MB</p>
              </div>
            )}
            {way === "text" && <textarea aria-label="Text of your old resume" value={text} onChange={(e) => setText(e.target.value)} maxLength={20000} rows={9} placeholder="Copy everything from your old resume and paste it here" className={`${field} mt-3 font-normal`} />}
            {way === "saved" && <p className="mt-3 text-sm text-slate-600">We keep your facts and rewrite the summary, the points and the skills for the role above.</p>}
            {way === "saved" && <select aria-label="Saved resume" value={saved} onChange={(e) => setSaved(e.target.value)} className={`${field} mt-3 sm:max-w-md`}>{mine.map((r) => <option key={r.id} value={r.id}>{r.role}</option>)}</select>}
          </fieldset>
          {!job && <fieldset className="mt-6"><legend className="text-sm font-semibold text-slate-700">Subjects you studied in PGDM <span className="font-normal text-slate-500">(optional, helps freshers most)</span></legend>
            <p className="mt-1 text-xs text-slate-500">Tick only subjects you really studied. They go under Relevant coursework and show what you know.</p>
            <div className="mt-2 flex flex-wrap gap-2">{subjectsFor(role).slice(0, 16).map((w) => { const on = studied.includes(w); return <label key={w} className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-indigo-600 bg-indigo-50 text-indigo-800" : "border-slate-300 text-slate-700"}`}><input type="checkbox" checked={on} onChange={() => setStudied(on ? studied.filter((x) => x !== w) : [...studied, w])} className="accent-indigo-600" /> {w}</label>; })}</div>
          </fieldset>}
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}{onPlainCopy && way === "saved" && <> <button type="button" onClick={onPlainCopy} className="font-semibold underline">Copy it as it is and change it myself</button></>}</p>}
          <button disabled={busy !== null} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-70">{busy ? <><Loader2 size={16} className="animate-spin" /> Rewriting, this takes about a minute</> : "Make it ATS-friendly"}</button>
          <p className="mt-3 text-xs leading-5 text-slate-500">{quota && <b className="text-slate-700">AI rewrites left in the last 24 hours: {quota.left} of {quota.limit}. </b>}OpenAI reads your old resume to write the new one. We do not keep the old file.</p>
        </form>
      ) : (
        <div>
          <p className="mt-1 text-sm leading-6 text-slate-600">Nothing is saved yet. Read it once and keep only what is true, because you will be asked about it in the interview.</p>

          {made.numbers.length > 0 && <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p className="flex items-center gap-2 font-bold"><AlertCircle size={17} /> Check these numbers. We could not find them in your old resume.</p><ul className="mt-2 list-disc space-y-1 pl-5">{made.numbers.map((n) => <li key={n}>{n}</li>)}</ul></div>}

          <h3 className="mt-6 font-bold text-slate-900">Keywords for this role</h3>
          <p className="mt-1 text-sm text-slate-600">{made.jobs ? `Counted from ${made.jobs} real ${made.role} jobs on our job board.` : "Common words for this kind of role."} {made.found.length ? "Already in your resume:" : ""}</p>
          {made.found.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{made.found.map((w) => <li key={w} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"><CheckCircle2 size={13} /> {w}</li>)}</ul>}
          {made.missing.length > 0 && <fieldset className="mt-4"><legend className="text-sm font-semibold text-slate-800">Do you know any of these? Tick only what you can explain in an interview.</legend><div className="mt-2 flex flex-wrap gap-2">{made.missing.map((w) => { const on = known.includes(w); return <label key={w} className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-indigo-600 bg-indigo-50 text-indigo-800" : "border-slate-300 text-slate-700"}`}><input type="checkbox" checked={on} onChange={() => setKnown(on ? known.filter((x) => x !== w) : [...known, w])} className="accent-indigo-600" /> {w}</label>; })}</div></fieldset>}

          {made.changes.filter((c) => !alike(c.before, c.after)).length > 0 && <><h3 className="mt-6 font-bold text-slate-900">What changed</h3>
            <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200">{made.changes.filter((c) => !alike(c.before, c.after)).map((c, i) => <li key={i} className="grid gap-2 p-4 text-sm leading-6 md:grid-cols-[1fr_20px_1fr] md:gap-4"><p className="text-slate-500"><span className="block text-xs font-semibold">Old</span>{c.before}</p><ArrowRight size={16} className="hidden self-center text-slate-400 md:block" /><p className="text-slate-900"><span className="block text-xs font-semibold text-indigo-700">New</span>{c.after}</p></li>)}</ul></>}

          <details className="mt-5 rounded-xl border border-slate-200"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-indigo-700">See the whole new resume</summary>
            <div className="border-t border-slate-200 p-4 text-sm leading-6 text-slate-900">{linesOf({ ...made.content, skills: [...skillList(made.content.skills), ...known].join(", ") }).map((l, i) => l.kind === "heading" ? <p key={i} className="mt-3 border-b border-slate-300 text-xs font-bold">{l.text}</p> : <p key={i} className={`flex justify-between gap-3 ${l.kind === "name" ? "text-lg font-bold" : l.kind === "headline" ? "font-bold" : l.kind === "title" ? "mt-1 font-bold" : ""}`}><span className="min-w-0 break-words">{l.kind === "bullet" && "• "}{l.text}</span>{l.right && <span className="shrink-0 font-normal">{l.right}</span>}</p>)}</div>
          </details>

          {same && <p className="mt-5 rounded-xl bg-slate-100 p-3 text-sm text-slate-800">You already have a {same.role} resume here. Saving replaces what is in it.</p>}
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          <div className="mt-5 flex flex-wrap gap-2"><button type="button" disabled={busy !== null} onClick={() => void save()} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-70">{busy === "save" ? "Saving…" : same ? "Replace and open it" : "Save and open it"}</button><button type="button" disabled={busy !== null} onClick={() => { setMade(null); setError(""); dropDraft(studentId); }} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Throw it away and start again</button></div>
        </div>
      )}
    </section>
  );
}
