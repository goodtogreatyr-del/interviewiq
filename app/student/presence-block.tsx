"use client";

import { Camera } from "lucide-react";
import { PRESENCE_DIMENSIONS, PRESENCE_LABELS } from "@/lib/interviews/presence";

// On-camera presence, shown beside the spoken-answer scores so a student sees both halves of an interview.
export default function PresenceBlock({ scores, overall, observations, improvements }: {
  scores: Record<string, number>; overall: number; observations?: string[]; improvements?: string[];
}) {
  const bar = (v: number) => (v >= 70 ? "bg-emerald-500" : v >= 60 ? "bg-amber-500" : "bg-rose-500");
  return (
    <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-violet-600 text-white"><Camera size={16} /></span>
          <div>
            <h4 className="font-semibold text-slate-900">On-camera presence</h4>
            <p className="text-xs text-slate-500">From still frames taken during the interview. No video was saved.</p>
          </div>
        </div>
        <div className="text-right"><span className="text-3xl font-bold text-violet-700">{overall}</span><span className="text-sm text-slate-500"> / 100</span></div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {PRESENCE_DIMENSIONS.filter((d) => typeof scores[d] === "number").map((d) => (
          <div key={d} className="rounded-xl bg-white p-3">
            <div className="flex justify-between gap-3 text-sm"><span className="text-slate-700">{PRESENCE_LABELS[d]}</span><strong className="text-slate-900">{scores[d]}/100</strong></div>
            <div className="mt-2 h-2 rounded-full bg-slate-200"><div className={`h-2 rounded-full ${bar(scores[d])}`} style={{ width: `${scores[d]}%` }} /></div>
          </div>
        ))}
      </div>

      {observations && observations.length > 0 && (
        <div className="mt-4"><h5 className="text-sm font-semibold text-slate-900">What the camera showed</h5><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">{observations.map((o) => <li key={o}>{o}</li>)}</ul></div>
      )}
      {improvements && improvements.length > 0 && (
        <div className="mt-3"><h5 className="text-sm font-semibold text-slate-900">Fix before your real interview</h5><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">{improvements.map((o) => <li key={o}>{o}</li>)}</ul></div>
      )}
    </div>
  );
}
