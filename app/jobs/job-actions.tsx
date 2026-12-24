"use client";

import { useState } from "react";
import { Bookmark, BookmarkCheck, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const day = (iso: string | null) => (iso ? ` on ${new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}` : "");

// Saved, and the answer to "did you apply?". The question appears only after the job was opened.
export default function JobActions({ jobId, applied: a, appliedAt, resumeRole, opened, saved: s }: { jobId: string; applied: boolean; appliedAt: string | null; resumeRole: string | null; opened: boolean; saved: boolean }) {
  const [applied, setApplied] = useState(a);
  const [when, setWhen] = useState(appliedAt);
  const [asking, setAsking] = useState(opened && !a);
  const [saved, setSaved] = useState(s);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function mark(next: boolean) {
    setBusy(true); setError(false);
    const { error: failed } = await createClient().rpc("job_mark_applied", { p_job_id: jobId, p_applied: next });
    setBusy(false);
    if (failed) { setError(true); return; }
    setApplied(next); setWhen(next ? new Date().toISOString() : null); setAsking(!next);
  }
  async function save() {
    setBusy(true); setError(false);
    const { error: failed } = await createClient().rpc("job_record_action", { p_job_id: jobId, p_action: saved ? "save_off" : "save_on" });
    setBusy(false);
    if (failed) setError(true); else setSaved(!saved);
  }
  const small = "rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-60";

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {error && <span role="alert" className="font-semibold text-red-700">Not saved. Try again.</span>}
      {applied && <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700"><CheckCircle2 size={15} /> Applied{day(when)}{resumeRole && ` with ${resumeRole} resume`}<button type="button" disabled={busy} onClick={() => void mark(false)} className="ml-1 font-semibold text-slate-500 underline">Undo</button></span>}
      {!applied && asking && <span className="flex items-center gap-2"><span className="font-semibold text-slate-700">Did you apply?</span><button type="button" disabled={busy} onClick={() => void mark(true)} className={`${small} border-emerald-600 bg-emerald-600 text-white`}>Yes</button><button type="button" onClick={() => setAsking(false)} className={`${small} border-slate-300 text-slate-600`}>Not yet</button></span>}
      <button type="button" disabled={busy} aria-pressed={saved} onClick={() => void save()} className={`${small} inline-flex items-center gap-1.5 ${saved ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`}>{saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />} {saved ? "Saved" : "Save"}</button>
    </div>
  );
}
