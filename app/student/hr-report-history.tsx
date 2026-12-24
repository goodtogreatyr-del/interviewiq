"use client";

import VideoReport from "@/components/video-report";
import type { RecordingInfo } from "@/lib/interviews/modes";
import type { PresenceData } from "@/lib/interviews/presence";
import { useEffect, useState } from "react";
import { FileText, RefreshCw } from "lucide-react";

type Report = {
  id: string;
  interview_id: string;
  overall_score: number;
  rubric_scores: Record<string, number>;
  presence_overall: number | null;
  presence_scores: PresenceData | null;
  recording: RecordingInfo | null;
  interview_sessions: { media_mode: string } | { media_mode: string }[] | null;
  feedback: string;
  strengths: string[];
  improvement_areas: string[];
  recommendations: string[];
  assessment_version: string;
  created_at: string;
};

const labels: Record<string, string> = {
  answer_relevance: "Answer relevance",
  communication_clarity: "Communication clarity",
  structured_thinking: "Structured thinking",
  examples_and_evidence: "Examples and evidence",
  self_awareness_and_growth: "Self-awareness and growth",
  interpersonal_and_teamwork: "Interpersonal skills and teamwork",
  leadership_and_problem_solving: "Leadership and problem-solving",
  career_motivation: "Career motivation",
};

export default function HrReportHistory() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadReports() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/interviews/hr/reports", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load saved reports.");
      setReports(data.reports ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load saved reports.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReports();
    const handleSaved = () => { void loadReports(); };
    window.addEventListener("interviewiq:hr-report-saved", handleSaved);
    return () => window.removeEventListener("interviewiq:hr-report-saved", handleSaved);
  }, []);

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><FileText size={19} className="text-indigo-600"/> My HR assessment history</h2>
          <p className="mt-1 text-sm text-slate-500">Your saved practice reports remain available when you return to your account.</p>
        </div>
        <button onClick={() => void loadReports()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15}/> Refresh</button>
      </div>

      {loading && <p className="mt-5 text-sm text-slate-500">Loading your saved reports…</p>}
      {error && <p role="alert" className="mt-5 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {!loading && !error && reports.length === 0 && <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No saved HR assessments yet. Complete an HR practice interview and generate your first report.</p>}

      <div className="mt-5 space-y-4">
        {reports.map((report) => (
          <article key={report.id} className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">HR practice assessment</p>
                <p className="mt-1 text-xs text-slate-500">{new Date(report.created_at).toLocaleString()}</p>
              </div>
              <div className="text-right"><p className="text-2xl font-bold text-indigo-700">{Math.round(Number(report.overall_score))}<span className="text-sm font-medium text-slate-400"> / 100</span></p><p className="text-xs text-slate-500">Readiness indicator</p>{report.presence_overall != null && <p className="mt-1 text-xs font-semibold text-violet-700">On camera: {report.presence_overall}/100</p>}</div>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-700">{report.feedback}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div><h3 className="text-sm font-semibold text-slate-800">Competency scores</h3><ul className="mt-2 space-y-1">{Object.entries(report.rubric_scores ?? {}).map(([key, score]) => <li key={key} className="flex justify-between gap-3 text-sm text-slate-600"><span>{labels[key] ?? key}</span><strong className="text-slate-800">{score}/100</strong></li>)}</ul></div>
              <div className="space-y-3">
                <div><h3 className="text-sm font-semibold text-slate-800">Strengths</h3><ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{(report.strengths ?? []).map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                <div><h3 className="text-sm font-semibold text-slate-800">Areas to improve</h3><ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{(report.improvement_areas ?? []).map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                <div><h3 className="text-sm font-semibold text-slate-800">Recommended next steps</h3><ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{(report.recommendations ?? []).map((item, index) => <li key={index}>{item}</li>)}</ul></div>
              </div>
            </div>
            {(report.recording || report.presence_scores) && <details className="mt-4 rounded-xl border border-violet-200 p-3"><summary className="cursor-pointer text-sm font-semibold text-violet-800">Video and on-camera analysis</summary><div className="mt-3"><VideoReport interviewId={report.interview_id} mode={(Array.isArray(report.interview_sessions) ? report.interview_sessions[0] : report.interview_sessions)?.media_mode ?? "audio"} presence={report.presence_scores} overall={report.presence_overall} recording={report.recording} hasReport /></div></details>}
            <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-400">Practice feedback only · Not a hiring decision · Report version {report.assessment_version}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
