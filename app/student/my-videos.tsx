"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Video } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import VideoReport from "@/components/video-report";
import { canWatch, daysLeft, MODE_LABELS } from "@/lib/interviews/modes";
import { recordingsFor } from "@/lib/interviews/recordings";
import { MIN_ANSWERS } from "@/lib/interviews/last-answer";
import type { RecordingInfo } from "@/lib/interviews/modes";
import type { PresenceData } from "@/lib/interviews/presence";

type Report = { interview_id: string; overall_score: number | null; presence_overall: number | null; presence_scores: PresenceData | null };
type Item = { id: string; type: string; mode: string; date: string; answers: number; report: Report | null; recording: RecordingInfo | null };

// The student's own video interviews: watch, and read what the camera showed. Row-level security returns only their own.
export default function MyVideos() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase.from("interview_sessions")
      .select("id, interview_type, media_mode, started_at, transcript")
      .eq("status", "completed").in("media_mode", ["frames", "full", "deep"])
      .order("started_at", { ascending: false }).limit(12);
    if (error) { setFailed(true); return; }
    const ids = (data ?? []).map((s) => s.id as string);
    const [recordings, { data: reports }] = await Promise.all([
      recordingsFor(supabase, ids),
      ids.length ? supabase.from("assessment_reports").select("interview_id, overall_score, presence_overall, presence_scores").in("interview_id", ids) : Promise.resolve({ data: [] }),
    ]);
    const byId = new Map(((reports ?? []) as Report[]).map((r) => [r.interview_id, r]));
    setFailed(false);
    setItems((data ?? []).map((s) => ({
      id: s.id, type: s.interview_type === "HR" ? "HR" : "Domain", mode: s.media_mode,
      date: s.started_at ? new Date(s.started_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "",
      answers: Array.isArray(s.transcript) ? s.transcript.filter((e: { speaker?: string }) => e.speaker === "You").length : 0,
      report: byId.get(s.id) ?? null, recording: recordings.get(s.id) ?? null,
    })));
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => { void load(); };
    const events = ["interviewiq:hr-report-saved", "interviewiq:domain-report-saved", "interviewiq:video-saved"];
    events.forEach((e) => window.addEventListener(e, refresh));
    return () => events.forEach((e) => window.removeEventListener(e, refresh));
  }, [load]);

  return (
    <section id="my-videos" className="mt-8 scroll-mt-6 rounded-2xl border border-violet-200 bg-white p-6 shadow-sm">
      <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Video size={19} className="text-violet-600" /> My video interviews</h2>
      <p className="mt-1 text-sm leading-6 text-slate-500">Watch yourself and read what the camera showed. Videos are deleted after 15 days; the analysis stays.</p>
      {failed && <p role="alert" className="mt-4 text-sm text-rose-700">Your videos could not be loaded. Refresh the page.</p>}
      {items && !items.length && <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No video interviews yet. Choose “Video interview” below when you start your next one.</p>}
      <div className="mt-4 space-y-3">
        {items?.map((v, i) => (
          <details key={v.id} open={i === 0 ? true : undefined} className="group rounded-xl border border-slate-200">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-6 gap-y-1 p-4">
              <span className="min-w-[170px] flex-1"><b className="text-sm text-slate-900">{v.type} interview</b><span className="mt-0.5 block text-xs text-slate-500">{MODE_LABELS[v.mode]} · {v.date}</span></span>
              <span className="text-xs text-slate-600">On camera <b className="text-base text-violet-700">{v.report?.presence_overall ?? "–"}</b></span>
              <span className="text-xs text-slate-500">{v.recording ? (canWatch(v.recording) ? `Video: ${daysLeft(v.recording.expires_at)} ${daysLeft(v.recording.expires_at) === 1 ? "day" : "days"} left` : "Video deleted") : "No video saved"}</span>
              <ChevronDown size={18} className="text-slate-400 transition group-open:rotate-180" />
            </summary>
            <div className="border-t border-slate-100 p-4">
              <VideoReport interviewId={v.id} mode={v.mode} presence={v.report?.presence_scores ?? null} overall={v.report?.presence_overall ?? null} recording={v.recording} hasReport={!!v.report} />
              {!v.report && <p className="mt-3 text-sm leading-6 text-slate-600">{v.answers < MIN_ANSWERS ? `No analysis: only ${v.answers} ${v.answers === 1 ? "answer was" : "answers were"} recorded and a report needs ${MIN_ANSWERS}.` : "The analysis appears after you generate the assessment for this interview."}</p>}
              {v.report && !v.report.presence_scores && v.mode !== "deep" && <p className="mt-3 text-sm text-slate-600">No on-camera analysis was saved for this interview.</p>}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
