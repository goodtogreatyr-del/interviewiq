"use client";

import { useState } from "react";
import { Bookmark, BookmarkCheck, CheckCircle2, Circle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function JobActions({ jobId, applied: a, saved: s }: { jobId: string; applied: boolean; saved: boolean }) {
  const [applied, setApplied] = useState(a);
  const [saved, setSaved] = useState(s);
  const [busy, setBusy] = useState(false);

  async function record(action: string, apply: () => void, undo: () => void) {
    if (busy) return;
    setBusy(true);
    apply();
    const { error } = await createClient().rpc("job_record_action", { p_job_id: jobId, p_action: action });
    if (error) undo();
    setBusy(false);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => record(applied ? "applied_off" : "applied_on", () => setApplied(!applied), () => setApplied(applied))}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${applied ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`}
      >
        {applied ? <CheckCircle2 size={14} /> : <Circle size={14} />} {applied ? "Applied" : "I applied"}
      </button>
      <button
        type="button"
        onClick={() => record(saved ? "save_off" : "save_on", () => setSaved(!saved), () => setSaved(saved))}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${saved ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`}
      >
        {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />} {saved ? "Saved" : "Save"}
      </button>
    </div>
  );
}
