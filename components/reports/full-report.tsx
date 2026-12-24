"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import VideoReport from "@/components/video-report";
import { MODE_LABELS } from "@/lib/interviews/modes";
import { DOMAIN_SKILLS, HR_SKILLS } from "@/lib/growth";
import { dayText, durationText, timeText, typeText, type ReportEntry } from "@/lib/reports";

function Block({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (!items.length) return null;
  return <div className={`rounded-xl p-4 ${tone}`}><h3 className="text-sm font-bold text-slate-900">{title}</h3><ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-6 text-slate-700">{items.map((t, i) => <li key={i}>{t}</li>)}</ul></div>;
}

// Everything about one interview, opened only on request.
export default function FullReport({ entry, onClose, onChanged }: { entry: ReportEntry; onClose: () => void; onChanged: () => void }) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = before; };
  }, []);
  const labels = entry.type === "HR" ? HR_SKILLS : DOMAIN_SKILLS;
  const isVideo = entry.mode !== "audio";

  return (
    <dialog ref={dialog} onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }} aria-label="Full interview report"
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-2xl bg-white p-0 backdrop:bg-slate-900/50">
      <div className="min-h-full p-5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-indigo-700">{entry.type === "HR" ? "HR interview" : "Domain interview"} · {MODE_LABELS[entry.mode]}</p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">{entry.type === "HR" ? "HR" : typeText(entry)}{entry.target ? `, ${entry.target}` : ""}</h2>
            <p className="mt-1 text-sm text-slate-500">{dayText(entry.date)}, {timeText(entry.date)} · {durationText(entry.seconds)} · {entry.answers} answers</p>
          </div>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close the report" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"><X size={18} /></button>
        </div>
        <div className="mt-5 flex gap-3">
          {entry.overall !== null && <div className="flex-1 rounded-xl bg-indigo-50 p-4"><p className="text-xs font-semibold text-slate-600">Answers</p><p className="text-3xl font-bold text-indigo-700">{entry.overall}<span className="text-sm font-medium text-slate-400"> / 100</span></p></div>}
          {entry.presenceOverall !== null && <div className="flex-1 rounded-xl bg-violet-50 p-4"><p className="text-xs font-semibold text-slate-600">On camera</p><p className="text-3xl font-bold text-violet-700">{entry.presenceOverall}<span className="text-sm font-medium text-slate-400"> / 100</span></p></div>}
        </div>
        {entry.feedback && <p className="mt-5 text-sm leading-7 text-slate-700">{entry.feedback}</p>}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Block title="Strengths" items={entry.strengths} tone="bg-emerald-50" />
          <Block title="Areas to improve" items={entry.weaknesses} tone="bg-rose-50" />
        </div>
        <div className="mt-3"><Block title="What to do next" items={entry.recommendations} tone="bg-slate-50" /></div>
        {entry.evidence.length > 0 && (
          <details className="mt-3 rounded-xl border border-slate-200 p-4">
            <summary className="cursor-pointer text-sm font-bold text-slate-900">What was said in the interview ({entry.evidence.length})</summary>
            <div className="mt-3 space-y-3">{entry.evidence.map((e, i) => <blockquote key={i} className="text-sm leading-6"><p className="font-semibold text-slate-800">{labels[e.competency] ?? e.competency}</p><p className="italic text-slate-600">“{e.quote}”</p><p className="text-slate-500">{e.interpretation}</p></blockquote>)}</div>
          </details>
        )}
        {isVideo && <div className="mt-6"><h3 className="mb-3 text-base font-bold text-slate-900">Video</h3><VideoReport interviewId={entry.id} mode={entry.mode} presence={entry.presence} overall={entry.presenceOverall} recording={entry.recording} hasReport={entry.hasReport} onDone={onChanged} /></div>}
        <p className="mt-6 text-xs text-slate-400">Practice feedback only. Not a hiring decision.</p>
      </div>
    </dialog>
  );
}
