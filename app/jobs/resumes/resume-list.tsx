"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Copy, Download, FileText, FileUp, PenLine, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import OldResume, { readDraft, draftKey, type Draft } from "./old-resume";
import RolePicker from "./role-picker";
import { sameRole, type ResumeContent } from "@/lib/resume/content";

export type ResumeCard = { id: string; role: string; content: ResumeContent; updated: string; left: number; used: number; origin?: "job_search" | "campus"; madeFor?: string };
const small = "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50";
type Way = "file" | "saved" | "scratch";

// One flow for every new resume: first the role, then how to start. A role that already has a resume is not made
// twice: the student improves the one they have.
export default function ResumeList({ resumes, recent, start, studentId, collegeId, askedRole, back }: { resumes: ResumeCard[]; recent: string[]; start: ResumeContent; studentId: string; collegeId: string; askedRole: string; back: string | null }) {
  const router = useRouter();
  const [making, setMaking] = useState(resumes.length === 0 || Boolean(askedRole));
  const [role, setRole] = useState(askedRole || (resumes.length === 0 ? recent[0] ?? "" : ""));
  const [pickerKey, setPickerKey] = useState(0);
  const [way, setWay] = useState<Way | null>(null);
  const [from, setFrom] = useState(resumes[0]?.id ?? "");
  const [rewriting, setRewriting] = useState(false);
  const [redo, setRedo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reviewing, setReviewing] = useState(false);
  useEffect(() => { setDraft(readDraft(studentId)); }, [studentId]);

  const tail = back ? `?back=${encodeURIComponent(back)}` : "";
  const name = role.replace(/\s+/g, " ").trim();
  const same = name.length >= 2 ? resumes.find((r) => sameRole(r.role, name)) : undefined;
  const mine = resumes.map((r) => ({ id: r.id, role: r.role }));
  const reset = () => { setWay(null); setRewriting(false); setRedo(false); setError(""); };

  async function scratch() {
    setBusy(true); setError("");
    const { data, error: failed } = await createClient().from("student_resumes").insert({ student_id: studentId, college_id: collegeId, target_role: name, content: start }).select("id").single();
    if (failed || !data) { setBusy(false); setError(failed?.message.includes("up to 12") ? failed.message : "The resume could not be created. Check your internet and try again."); return; }
    router.push(`/jobs/resumes/${data.id}${tail}`);
  }
  async function plainCopy() {
    setBusy(true); setError("");
    const content = resumes.find((r) => r.id === from)?.content ?? start;
    const { data, error: failed } = await createClient().from("student_resumes").insert({ student_id: studentId, college_id: collegeId, target_role: name, content }).select("id").single();
    if (failed || !data) { setBusy(false); setError("The resume could not be created. Try again."); return; }
    router.push(`/jobs/resumes/${data.id}${tail}`);
  }
  async function remove(id: string) {
    setBusy(true); setError("");
    const { error: failed } = await createClient().from("student_resumes").delete().eq("id", id);
    setBusy(false); setRemoving(null);
    if (failed) setError("The resume could not be deleted. Try again."); else router.refresh();
  }
  const discard = () => { try { localStorage.removeItem(draftKey(studentId)); } catch { /* storage off */ } setDraft(null); setReviewing(false); };

  const option = (id: Way, icon: React.ReactNode, title: string, text: string) => (
    <button type="button" aria-pressed={way === id} onClick={() => { setWay(id); setRewriting(false); setError(""); }} className={`flex w-full items-start gap-3 rounded-xl border-2 p-4 text-left ${way === id ? "border-indigo-600 bg-indigo-50" : "border-slate-200 bg-white hover:border-slate-300"}`}>
      <span className="mt-0.5 text-indigo-600">{icon}</span><span><b className="block text-sm text-slate-900">{title}</b><span className="mt-0.5 block text-xs leading-5 text-slate-600">{text}</span></span>
    </button>
  );

  return (
    <div className="space-y-4">
      {back && <Link href={back} className="inline-block text-sm font-semibold text-indigo-700">← Back to the job you were applying to</Link>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {draft && !reviewing && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="mr-auto"><b>You did not save your {draft.made.role} resume.</b> The AI made it {new Date(draft.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}. Pick up where you left off.</p>
          <button type="button" onClick={() => { setReviewing(true); setMaking(false); }} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Review and save it</button>
          <button type="button" onClick={discard} className="rounded-xl px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100">Throw it away</button>
        </div>
      )}
      {draft && reviewing && <OldResume mine={mine} recent={recent} studentId={studentId} collegeId={collegeId} startRole={draft.made.role} tail={tail} initialMade={draft.made} onClose={() => { setReviewing(false); setDraft(readDraft(studentId)); }} />}

      {!making && !reviewing && <button type="button" onClick={() => { setMaking(true); reset(); setRole(""); setPickerKey((n) => n + 1); }} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"><Plus size={16} /> New resume</button>}

      {making && !reviewing && (
        <section aria-labelledby="new-title" className="rounded-2xl border border-slate-200 bg-white p-4 md:p-6">
          <div className="flex items-start justify-between gap-3"><h2 id="new-title" className="text-lg font-bold text-slate-900">New resume</h2>{resumes.length > 0 && <button type="button" onClick={() => { setMaking(false); reset(); }} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>}</div>
          <p className="mt-1 text-sm text-slate-600">Make one resume for each kind of role, not one for each job.</p>
          <RolePicker key={pickerKey} recent={recent} value={role} onChange={(r) => { setRole(r); reset(); }} />

          {same && !redo && (
            <div className="mt-5 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-sm text-slate-800">
              <p><b>You already have a {same.role} resume.</b> No need for a second one: improve this one.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/jobs/resumes/${same.id}${tail ? `${tail}&` : "?"}step=3`} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"><Sparkles size={14} /> Check it for missing keywords</Link>
                <Link href={`/jobs/resumes/${same.id}${tail}`} className={small}><Pencil size={14} /> Open it</Link>
                <button type="button" onClick={() => { setRedo(true); setWay("file"); }} className={small}><FileUp size={14} /> Make it again from my old resume file</button>
              </div>
            </div>
          )}

          {name.length >= 2 && (!same || redo) && (
            <div className="mt-6">
              <p className="text-sm font-semibold text-slate-700">How do you want to make your {name} resume?</p>
              <div className="mt-2 grid gap-2 md:grid-cols-3">
                {option("file", <FileUp size={20} />, "From my old resume file", `Upload your PDF or Word file. AI rewrites it for ${name}, and you check it.`)}
                {resumes.length > 0 && !redo && option("saved", <Copy size={20} />, "From a resume saved here", `AI rewrites one of your resumes for ${name}, keeping your facts.`)}
                {!redo && option("scratch", <PenLine size={20} />, "From scratch, step by step", "Fill in one part at a time. Your name and college are already filled in.")}
              </div>

              {way === "file" && <div className="mt-4"><OldResume key={`file|${name}`} mine={mine} recent={recent} studentId={studentId} collegeId={collegeId} startRole={name} tail={tail} fixedRole ways={["file", "text"]} onClose={reset} /></div>}
              {way === "saved" && !rewriting && (
                <div className="mt-4 flex flex-wrap items-end gap-3">
                  <label className="text-sm font-semibold text-slate-700">Which resume?<select value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 block rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium">{resumes.map((r) => <option key={r.id} value={r.id}>My {r.role} resume</option>)}</select></label>
                  <button type="button" onClick={() => setRewriting(true)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white"><Sparkles size={16} /> Rewrite it for {name}</button>
                </div>
              )}
              {way === "saved" && rewriting && <div className="mt-4"><OldResume key={`saved|${from}|${name}`} mine={mine} recent={recent} studentId={studentId} collegeId={collegeId} startRole={name} tail={tail} fixedRole copyFrom={from} onPlainCopy={() => void plainCopy()} onClose={reset} /></div>}
              {way === "scratch" && <button type="button" disabled={busy} onClick={() => void scratch()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Creating…" : <>Start my {name} resume <ArrowRight size={16} /></>}</button>}
            </div>
          )}
        </section>
      )}

      {resumes.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2">
          {resumes.map((r) => (
            <li key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
              <div className="flex items-start gap-3"><FileText size={20} className="mt-0.5 shrink-0 text-indigo-600" /><div className="min-w-0"><h2 className="font-bold text-slate-900">{r.role}</h2><OriginBadge origin={r.origin} madeFor={r.madeFor} /><p className="mt-0.5 text-xs leading-5 text-slate-500">Changed {new Date(r.updated).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })} · {r.used ? `used for ${r.used} ${r.used === 1 ? "application" : "applications"}` : "not used yet"}</p>
                <p className={`mt-1 text-xs font-semibold ${r.left ? "text-amber-700" : "text-emerald-700"}`}>{r.left ? `Not finished: ${r.left} ${r.left === 1 ? "thing" : "things"} still to do` : "Ready to send"}</p></div></div>
              {removing === r.id ? (
                <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-900">Delete this resume for good? Your applications stay.<div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={() => void remove(r.id)} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white">Yes, delete</button><button type="button" onClick={() => setRemoving(null)} className={small}>Keep it</button></div></div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href={`/jobs/resumes/${r.id}${tail}`} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white">{r.left ? <><ArrowRight size={14} /> Continue where I left off</> : <><Pencil size={14} /> Edit</>}</Link>
                  <a href={`/api/resumes/${r.id}?format=pdf`} className={small}><Download size={14} /> PDF</a>
                  <a href={`/api/resumes/${r.id}?format=docx`} className={small}><Download size={14} /> Word</a>
                  <button type="button" onClick={() => { setMaking(true); setRole(""); setPickerKey((n) => n + 1); setFrom(r.id); setWay("saved"); setRewriting(false); setRedo(false); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={small}><Copy size={14} /> Use for another role</button>
                  <button type="button" aria-label={`Delete ${r.role} resume`} onClick={() => setRemoving(r.id)} className={`${small} text-red-700`}><Trash2 size={14} /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Where a resume was made: here in Job Search, or in Opportunity Hub for one campus job
export function OriginBadge({ origin, madeFor }: { origin?: string; madeFor?: string }) {
  return origin === "campus"
    ? <span className="mt-1 inline-block rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">Made in Opportunity Hub{madeFor ? ` · ${madeFor}` : ""}</span>
    : <span className="mt-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Made in Job Search</span>;
}
