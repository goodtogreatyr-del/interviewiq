"use client";

import { useState } from "react";
import { Camera, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const OPTIONS = [
  { value: "student_choice", title: "Let each student choose", note: "Students pick voice only, camera, or camera with a full review before each interview." },
  { value: "audio_only", title: "Voice only for everyone", note: "The camera option is hidden. Nothing visual is analysed." },
  { value: "frames", title: "Camera, light check", note: "A picture every 20 seconds. Cheapest way to add presence feedback." },
  { value: "full", title: "Camera, full interview review", note: "A picture every 5 seconds across the whole interview, so it also shows where presence dropped. Costs a little more per interview." },
] as const;

// The placement team sets this once for the whole college, from the same page as the rest of the setup.
export default function VideoModeSetting({ current, canEdit }: { current: string; canEdit: boolean }) {
  const [mode, setMode] = useState(current);
  const [saving, setSaving] = useState("");
  const [note, setNote] = useState("");

  async function choose(value: string) {
    if (!canEdit || value === mode) return;
    setSaving(value);
    setNote("");
    const { error } = await createClient().rpc("set_college_video_mode", { p_mode: value });
    if (error) {
      setNote("Could not save. Only a college admin or placement head can change this.");
    } else {
      setMode(value);
      setNote(`Saved. Every new interview now uses: ${OPTIONS.find((o) => o.value === value)?.title ?? value}. Students already on a page should refresh.`);
    }
    setSaving("");
  }

  return (
    <section className="mt-10 rounded-2xl border border-violet-200 bg-white p-6 shadow-sm">
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-600 text-white"><Camera size={17} /></span>
        <div>
          <h2 className="font-bold text-slate-900">Interview camera policy</h2>
          <p className="text-xs text-slate-500">Applies to every student in this college, for both HR and Domain interviews.</p>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" disabled={!canEdit || saving !== ""} onClick={() => void choose(o.value)}
            className={`rounded-xl border p-4 text-left disabled:opacity-70 ${mode === o.value ? "border-violet-500 bg-violet-50/50 ring-2 ring-violet-100" : "border-slate-200 hover:border-violet-300"}`}>
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">{mode === o.value && <Check size={15} className="text-violet-600" />}{o.title}</span>
            <span className="mt-1 block text-xs leading-5 text-slate-500">{o.note}</span>
          </button>
        ))}
      </div>

      <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
        No video is ever recorded, uploaded or stored. The browser takes still pictures during the interview, they are reviewed once, and they are discarded in the same request. Only the five presence scores are saved, and they appear in the student&apos;s growth view, the analytics page and the Excel report.
      </p>
      <p className="mt-3 text-sm text-slate-700">Current policy: <b>{OPTIONS.find((o) => o.value === mode)?.title ?? mode}</b></p>
      {note && <p className={`mt-2 rounded-lg px-3 py-2 text-xs font-semibold ${note.startsWith("Saved") ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{note}</p>}
      {!canEdit && <p className="mt-2 text-xs text-slate-400">You have view-only access to this setting.</p>}
    </section>
  );
}
