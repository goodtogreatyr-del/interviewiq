"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import VideoReport from "@/components/video-report";
import { canWatch, daysLeft, MODE_LABELS } from "@/lib/interviews/modes";
import { MIN_ANSWERS } from "@/lib/interviews/last-answer";
import { dayText, durationText, timeText, typeText, type ReportEntry } from "@/lib/reports";

// Every video interview, newest first, with its player, the review and how long the video will be kept.
export default function VideoList({ list, onChanged, onOpenReport }: { list: ReportEntry[]; onChanged: () => void; onOpenReport: (e: ReportEntry) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="space-y-2">
      {list.map((e) => {
        const watch = e.recording && canWatch(e.recording);
        const left = e.recording ? daysLeft(e.recording.expires_at) : 0;
        return (
          <li key={e.id} className="overflow-hidden rounded-xl border border-slate-200">
            <button type="button" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)} className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 p-3 text-left hover:bg-slate-50">
              <span className="min-w-[170px] flex-1"><b className="text-sm text-slate-900">{typeText(e)} · {dayText(e.date)}</b><span className="mt-0.5 block text-xs text-slate-500">{MODE_LABELS[e.mode]} · {timeText(e.date)} · {durationText(e.seconds)}</span></span>
              <span className="text-xs text-slate-600">Answers <b className="text-sm text-slate-900">{e.overall ?? "–"}</b></span>
              <span className="text-xs text-slate-600">On camera <b className="text-sm text-violet-700">{e.presenceOverall ?? "–"}</b></span>
              <span className="w-32 text-xs text-slate-600">{watch ? `Video kept ${left} more ${left === 1 ? "day" : "days"}` : e.recording ? "Video deleted" : "No video saved"}</span>
              <ChevronDown size={17} className={`text-slate-500 transition ${open === e.id ? "rotate-180" : ""}`} />
            </button>
            {open === e.id && (
              <div className="border-t border-slate-100 p-3 sm:p-4">
                {!e.hasReport && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{e.answers < MIN_ANSWERS ? `No analysis: only ${e.answers} ${e.answers === 1 ? "answer was" : "answers were"} recorded and a report needs ${MIN_ANSWERS}.` : "The assessment has not been generated for this interview yet."}</p>}
                {e.hasReport && e.presenceOverall === null && e.mode !== "deep" && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">The camera review was not saved for this interview.</p>}
                <VideoReport interviewId={e.id} mode={e.mode} presence={e.presence} overall={e.presenceOverall} recording={e.recording} hasReport={e.hasReport} onDone={onChanged} />
                {e.hasReport && <button type="button" onClick={() => onOpenReport(e)} className="mt-4 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Open the full report</button>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
