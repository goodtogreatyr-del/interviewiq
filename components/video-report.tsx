"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import PresenceBlock from "@/app/student/presence-block";
import VideoPlayer from "./video-player";
import { canWatch, daysLeft, type RecordingInfo } from "@/lib/interviews/modes";
import type { PresenceData } from "@/lib/interviews/presence";

// The video half of an interview report: the player, the analysis and, for Deep & Intense, the full-video review.
// The same component is used on the student's side and on the placement team's side.
export default function VideoReport({ interviewId, mode, presence, overall, recording, hasReport, onDone }: {
  interviewId: string; mode: string; presence: PresenceData | null; overall: number | null; recording: RecordingInfo | null; hasReport: boolean; onDone?: () => void;
}) {
  const [data, setData] = useState(presence);
  const [total, setTotal] = useState(overall);
  const [deep, setDeep] = useState<string>(recording?.deep_status ?? "none");
  const [problem, setProblem] = useState(recording?.deep_error ?? "");
  const [jump, setJump] = useState<{ at: number; n: number }>();
  const alive = useRef(true);
  const asked = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => { setData(presence); setTotal(overall); }, [presence, overall]);
  useEffect(() => { setDeep(recording?.deep_status ?? "none"); setProblem(recording?.deep_error ?? ""); }, [recording?.id, recording?.deep_status, recording?.deep_error]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const call = useCallback(async (action: "start" | "check") => {
    try {
      const response = await fetch("/api/interviews/deep", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ interviewId, action }) });
      const result = await response.json();
      if (!alive.current) return;
      if (result.status === "done" && result.presence) { setData(result.presence); setTotal(result.overall); setProblem(""); setDeep("done"); onDoneRef.current?.(); }
      else if (result.status === "running") setDeep("running");
      else if (result.status === "failed" || result.status === "refused") { setDeep("failed"); setProblem(result.error ?? "The full-video review did not finish."); }
    } catch { /* offline for a moment: the next check tries again */ }
  }, [interviewId]);

  const watchable = !!recording && canWatch(recording);
  const isDeep = mode === "deep";

  // the first review starts by itself once the assessment and the video are both saved
  useEffect(() => {
    if (!isDeep || !hasReport || !watchable || deep !== "none" || asked.current) return;
    asked.current = true;
    setDeep("running");
    void call("start");
  }, [isDeep, hasReport, watchable, deep, call]);

  useEffect(() => {
    if (deep !== "running") return;
    const timer = window.setInterval(() => void call("check"), 8000);
    return () => window.clearInterval(timer);
  }, [deep, call]);

  return (
    <div className="space-y-4">
      {recording && (watchable
        ? <div className="flex flex-wrap items-center gap-3"><VideoPlayer recordingId={recording.id} label="Watch the interview video" jump={jump} /><span className="text-xs text-slate-500">Deleted automatically in {daysLeft(recording.expires_at)} {daysLeft(recording.expires_at) === 1 ? "day" : "days"}</span></div>
        : <p className="text-xs text-slate-500">The video was deleted after 15 days. The analysis below stays.</p>)}

      {isDeep && deep === "running" && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-violet-50 p-3 text-sm leading-6 text-violet-900"><LoaderCircle size={17} className="mt-1 shrink-0 animate-spin" /> The full video is being reviewed with sound. This takes a few minutes. You can leave this page and come back; the result is collected when you open the report again.{data ? " Until then, this is the picture-based review." : ""}</p>
      )}
      {isDeep && deep === "failed" && (
        <div className="rounded-xl bg-rose-50 p-3 text-sm leading-6 text-rose-800">{problem || "The full-video review did not finish."}{watchable && (recording?.deep_attempts ?? 0) < 3 && <button type="button" onClick={() => { setDeep("running"); void call("start"); }} className="ml-3 rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700">Try again</button>}</div>
      )}

      {data && total != null && <PresenceBlock data={data} overall={total} onJump={watchable ? (at) => setJump((j) => ({ at, n: (j?.n ?? 0) + 1 })) : undefined} />}
    </div>
  );
}
