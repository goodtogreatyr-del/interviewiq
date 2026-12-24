"use client";

import { useState } from "react";
import { Check, UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const OPTIONS = [
  { value: "female", title: "Senior interviewer (female)", note: "Every student is interviewed by the senior female interviewer." },
  { value: "male", title: "Senior interviewer (male)", note: "Every student is interviewed by the senior male interviewer." },
  { value: "student_choice", title: "Let each student choose", note: "Students pick one of the two before each interview." },
];

export default function InterviewerSetting({ collegeId, current, canEdit }: { collegeId: string; current: string; canEdit: boolean }) {
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function choose(next: string, title: string) {
    if (busy || next === value) return;
    setBusy(true);
    setNote(null);
    const { error } = await createClient().rpc("set_college_interviewer", { p_college_id: collegeId, p_persona: next });
    if (error) setNote({ ok: false, text: "Not saved. Only a college admin or placement head can change this." });
    else { setValue(next); setNote({ ok: true, text: `Saved: ${title}. New HR and Domain interviews use this from now on.` }); }
    setBusy(false);
  }

  return (
    <section className="mt-10 rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white"><UserRound size={17} /></span>
        <div><h2 className="font-bold text-slate-900">Who interviews your students</h2><p className="text-xs leading-5 text-slate-500">Sets the voice and manner of the AI interviewer in every voice and video interview.</p></div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} disabled={!canEdit || busy} onClick={() => void choose(o.value, o.title)}
            className={`rounded-xl border p-4 text-left disabled:opacity-70 ${value === o.value ? "border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-100" : "border-slate-200 hover:border-indigo-300"}`}>
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">{value === o.value && <Check size={15} className="shrink-0 text-indigo-600" />}{o.title}</span>
            <span className="mt-1 block text-xs leading-5 text-slate-500">{o.note}</span>
          </button>
        ))}
      </div>
      {note && <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${note.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{note.text}</p>}
      {!canEdit && <p className="mt-3 text-xs text-slate-500">You have view-only access to this setting.</p>}
    </section>
  );
}
