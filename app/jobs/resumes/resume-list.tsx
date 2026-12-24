"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, Download, FileText, FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import OldResume from "./old-resume";
import RolePicker from "./role-picker";
import { type ResumeContent } from "@/lib/resume/content";

export type ResumeCard = { id: string; role: string; content: ResumeContent; updated: string; left: number; used: number };
const small = "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50";

export default function ResumeList({ resumes, recent, start, studentId, collegeId, askedRole, back }: { resumes: ResumeCard[]; recent: string[]; start: ResumeContent; studentId: string; collegeId: string; askedRole: string; back: string | null }) {
  const router = useRouter();
  const [making, setMaking] = useState(resumes.length === 0 || Boolean(askedRole));
  const [old, setOld] = useState(false);
  const [role, setRole] = useState(askedRole || recent[0] || "");
  const [pickerKey, setPickerKey] = useState(0);
  const [from, setFrom] = useState(resumes[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [tailor, setTailor] = useState<{ role: string; from: string } | null>(null);
  const tail = back ? `?back=${encodeURIComponent(back)}` : "";
  const same = resumes.find((r) => r.role.trim().toLowerCase() === role.trim().toLowerCase());

  async function create(plain = false) {
    const name = role.replace(/\s+/g, " ").trim();
    if (name.length < 2) { setError("Write the role first, for example Marketing Executive."); return; }
    if (same) { router.push(`/jobs/resumes/${same.id}${tail}`); return; }
    // a copy of another role's resume is rewritten for this role, not copied word for word
    if (from && !plain) { setError(""); setTailor({ role: name, from }); return; }
    setBusy(true); setError(""); setTailor(null);
    const content = resumes.find((r) => r.id === from)?.content ?? start;
    const { data, error: failed } = await createClient().from("student_resumes").insert({ student_id: studentId, college_id: collegeId, target_role: name, content }).select("id").single();
    if (failed || !data) { setBusy(false); setError(failed?.message.includes("up to 12") ? failed.message : "The resume could not be created. Check your internet and try again."); return; }
    router.push(`/jobs/resumes/${data.id}${tail}`);
  }
  async function remove(id: string) {
    setBusy(true); setError("");
    const { error: failed } = await createClient().from("student_resumes").delete().eq("id", id);
    setBusy(false); setRemoving(null);
    if (failed) setError("The resume could not be deleted. Try again."); else router.refresh();
  }

  return (
    <div className="space-y-4">
      {back && <Link href={back} className="inline-block text-sm font-semibold text-indigo-700">← Back to the job you were applying to</Link>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {tailor && <OldResume key={`${tailor.from}|${tailor.role}`} recent={recent} mine={resumes.map((r) => ({ id: r.id, role: r.role }))} studentId={studentId} collegeId={collegeId} startRole={tailor.role} tail={tail} copyFrom={tailor.from} onPlainCopy={() => void create(true)} onClose={() => setTailor(null)} />}
      {old && !tailor && <OldResume recent={recent} mine={resumes.map((r) => ({ id: r.id, role: r.role }))} studentId={studentId} collegeId={collegeId} startRole={askedRole || recent[0] || ""} tail={tail} onClose={() => setOld(false)} />}
      {!old && !tailor && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setOld(true); setError(""); }} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"><FileUp size={16} /> Change my old resume</button>
          {!making && <button type="button" onClick={() => setMaking(true)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"><Plus size={16} /> New resume for another role</button>}
        </div>
      )}
      {!old && !tailor && making && (
        <form onSubmit={(e) => { e.preventDefault(); void create(); }} className="rounded-2xl border border-slate-200 bg-white p-4 md:p-6">
          <h2 className="font-bold text-slate-900">{resumes.length ? "New resume" : "Or write a new one step by step"}</h2>
          <RolePicker key={pickerKey} recent={recent} value={role} onChange={setRole} />
          {resumes.length > 0 && !same && (
            <label className="mt-4 block text-sm font-semibold text-slate-700">Start from
              <select value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium sm:max-w-md">{resumes.map((r) => <option key={r.id} value={r.id}>A copy of my {r.role} resume</option>)}<option value="">An empty resume</option></select>
              {from && <span className="mt-1 block text-xs font-normal text-slate-500">Your facts are kept. The summary, the points and the skills are rewritten for this role, and you check them before saving.</span>}
            </label>
          )}
          {same && <p className="mt-3 text-sm text-slate-600">You already have a resume for this role.</p>}
          <div className="mt-5 flex gap-2"><button disabled={busy} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Creating…" : same ? "Open it" : from ? "Rewrite it for this role" : "Continue"}</button>{resumes.length > 0 && <button type="button" onClick={() => setMaking(false)} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>}</div>
        </form>
      )}

      {resumes.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2">
          {resumes.map((r) => (
            <li key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
              <div className="flex items-start gap-3"><FileText size={20} className="mt-0.5 shrink-0 text-indigo-600" /><div className="min-w-0"><h2 className="font-bold text-slate-900">{r.role}</h2><p className="mt-0.5 text-xs leading-5 text-slate-500">Changed {new Date(r.updated).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })} · {r.used ? `used for ${r.used} ${r.used === 1 ? "application" : "applications"}` : "not used yet"}</p>
                <p className={`mt-1 text-xs font-semibold ${r.left ? "text-amber-700" : "text-emerald-700"}`}>{r.left ? `${r.left} ${r.left === 1 ? "thing" : "things"} still to improve` : "Ready to send"}</p></div></div>
              {removing === r.id ? (
                <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-900">Delete this resume for good? Your applications stay.<div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={() => void remove(r.id)} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white">Yes, delete</button><button type="button" onClick={() => setRemoving(null)} className={small}>Keep it</button></div></div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href={`/jobs/resumes/${r.id}${tail}`} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"><Pencil size={14} /> Edit</Link>
                  <a href={`/api/resumes/${r.id}?format=pdf`} className={small}><Download size={14} /> PDF</a>
                  <a href={`/api/resumes/${r.id}?format=docx`} className={small}><Download size={14} /> Word</a>
                  <button type="button" onClick={() => { const next = recent.find((x) => x.toLowerCase() !== r.role.toLowerCase()) ?? ""; setFrom(r.id); setRole(next); setPickerKey((n) => n + 1); setOld(false); setTailor(null); setMaking(true); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={small}><Copy size={14} /> Copy for another role</button>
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
