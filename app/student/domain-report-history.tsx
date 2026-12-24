"use client";

import VideoReport from "@/components/video-report";
import type { RecordingInfo } from "@/lib/interviews/modes";
import type { PresenceData } from "@/lib/interviews/presence";
import { useEffect, useState } from "react";
import { FileText, RefreshCw, Sparkles } from "lucide-react";

type DomainContext = { specialization?: string; industry?: string; specialization_other?: string; industry_other?: string; target_role?: string; target_company?: string };
type InterviewRelation = {
  interview_type: string;
  interview_context: DomainContext | null;
} | Array<{
  interview_type: string;
  interview_context: DomainContext | null;
}> | null;

type PendingSession = {
  id: string;
  interview_context: DomainContext | null;
  started_at: string;
  completed_at: string | null;
};

type Report = {
  id: string;
  interview_id: string;
  overall_score: number;
  rubric_scores: Record<string, number>;
  presence_overall: number | null;
  presence_scores: PresenceData | null;
  recording: RecordingInfo | null;
  feedback: string;
  strengths: string[];
  improvement_areas: string[];
  evidence: { competency: string; quote: string; interpretation: string }[];
  recommendations: string[];
  assessment_version: string;
  created_at: string;
  interview_sessions: InterviewRelation;
};

const labels: Record<string, string> = {
  conceptual_knowledge: "Conceptual knowledge",
  business_application: "Business application",
  analytical_reasoning: "Analytical reasoning",
  problem_solving: "Problem-solving",
  industry_awareness: "Industry awareness",
  commercial_judgment: "Commercial judgment",
  communication_clarity: "Communication clarity",
  ethical_business_judgment: "Ethical business judgment",
};

function contextFromRelation(relation: InterviewRelation): DomainContext {
  const value = Array.isArray(relation) ? relation[0] : relation;
  return value?.interview_context ?? {};
}

function contextLabel(context: DomainContext | null) {
  const target = context?.target_role ? ` · ${context.target_role}${context.target_company ? ` at ${context.target_company}` : ""}` : "";
  const domain = context?.specialization === "Other" && context.specialization_other ? context.specialization_other : (context?.specialization ?? "MBA");
  const industry = context?.industry === "Other" && context.industry_other ? context.industry_other : (context?.industry ?? "Industry not specified");
  return `${domain} · ${industry}${target}`;
}

export default function DomainReportHistory() {
  const [reports, setReports] = useState<Report[]>([]);
  const [pendingSessions, setPendingSessions] = useState<PendingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});

  async function loadReports() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/interviews/domain/reports", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load saved domain reports.");
      setReports(Array.isArray(data.reports) ? data.reports : []);
      setPendingSessions(Array.isArray(data.pendingSessions) ? data.pendingSessions : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load saved domain reports.");
    } finally {
      setLoading(false);
    }
  }

  async function generatePendingAssessment(interviewId: string) {
    setGeneratingId(interviewId);
    setError("");
    setItemErrors((items) => { const next = { ...items }; delete next[interviewId]; return next; });
    try {
      const response = await fetch("/api/interviews/domain/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not generate this Domain assessment.");
      await loadReports();
      window.dispatchEvent(new Event("interviewiq:domain-report-saved"));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not generate this Domain assessment.";
      setItemErrors((items) => ({ ...items, [interviewId]: message }));
    } finally {
      setGeneratingId(null);
    }
  }

  async function dismissPending(interviewId: string) {
    setItemErrors((items) => { const next = { ...items }; delete next[interviewId]; return next; });
    try {
      const response = await fetch("/api/interviews/domain/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not remove this interview.");
      await loadReports();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not remove this interview.";
      setItemErrors((items) => ({ ...items, [interviewId]: message }));
    }
  }

  useEffect(() => {
    void loadReports();
    const handleSaved = () => { void loadReports(); };
    const handleCurrent = (event: Event) => {
      const detail = (event as CustomEvent<{ interviewId: string | null }>).detail;
      setCurrentId(detail?.interviewId ?? null);
      setItemErrors({});
      void loadReports();
    };
    window.addEventListener("interviewiq:domain-report-saved", handleSaved);
    window.addEventListener("interviewiq:domain-session-current", handleCurrent);
    return () => {
      window.removeEventListener("interviewiq:domain-report-saved", handleSaved);
      window.removeEventListener("interviewiq:domain-session-current", handleCurrent);
    };
  }, []);

  const visiblePending = pendingSessions.filter((session) => session.id !== currentId);

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><FileText size={19} className="text-indigo-600" /> My Domain assessment history</h2>
          <p className="mt-1 text-sm text-slate-500">Your saved specialization and industry practice reports.</p>
        </div>
        <button onClick={() => { setItemErrors({}); void loadReports(); }} disabled={loading || generatingId !== null} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15} /> Refresh</button>
      </div>

      {loading && <p className="mt-5 text-sm text-slate-500">Loading your saved domain reports…</p>}
      {error && <p role="alert" className="mt-5 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

      {!loading && visiblePending.length > 0 && (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h3 className="font-semibold text-amber-950">{currentId ? "Earlier interviews awaiting assessment" : "Completed interviews awaiting assessment"}</h3>
          <p className="mt-1 text-sm leading-5 text-amber-900">{currentId ? "Older completed interviews that do not have a report yet. Your latest interview is assessed with the button in the interview card above." : "Generate a report for a completed interview, including one you finished before refreshing this page."}</p>
          <div className="mt-3 space-y-2">
            {visiblePending.map((session) => (
              <div key={session.id} className="rounded-lg bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{contextLabel(session.interview_context)}</p>
                  <p className="mt-1 text-xs text-slate-500">Completed {session.completed_at ? new Date(session.completed_at).toLocaleString() : "recently"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void dismissPending(session.id)}
                  disabled={generatingId !== null}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  title="Remove this interview from the list. Your college can still see that it took place."
                >
                  Dismiss
                </button>
                <button
                  onClick={() => void generatePendingAssessment(session.id)}
                  disabled={generatingId !== null}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Sparkles size={15} />{generatingId === session.id ? "Generating…" : "Generate assessment"}
                </button>
                </div>
              </div>
              {itemErrors[session.id] && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{itemErrors[session.id]}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && !error && reports.length === 0 && visiblePending.length === 0 && !currentId && <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No saved Domain assessments yet. Complete a domain practice interview and generate your first report.</p>}

      <div className="mt-5 space-y-4">
        {reports.map((report) => {
          const context = contextFromRelation(report.interview_sessions);
          return (
            <article key={report.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">Domain practice assessment</p>
                  <p className="mt-1 text-xs text-slate-500">{contextLabel(context)}</p>
                  <p className="mt-1 text-xs text-slate-400">{new Date(report.created_at).toLocaleString()}</p>
                </div>
                <div className="text-right"><p className="text-2xl font-bold text-indigo-700">{Math.round(Number(report.overall_score))}<span className="text-sm font-medium text-slate-400"> / 100</span></p><p className="text-xs text-slate-500">Practice indicator</p>{report.presence_overall != null && <p className="mt-1 text-xs font-semibold text-violet-700">On camera: {report.presence_overall}/100</p>}</div>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-700">{report.feedback}</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">Competency scores</h3>
                  <ul className="mt-2 space-y-1">{Object.entries(report.rubric_scores ?? {}).map(([key, score]) => <li key={key} className="flex justify-between gap-3 text-sm text-slate-600"><span>{labels[key] ?? key}</span><strong className="text-slate-800">{score}/100</strong></li>)}</ul>
                </div>
                <div className="space-y-3">
                  <div><h3 className="text-sm font-semibold text-slate-800">Strengths</h3><ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{(report.strengths ?? []).map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                  <div><h3 className="text-sm font-semibold text-slate-800">Areas to improve</h3><ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{(report.improvement_areas ?? []).map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                  <div><h3 className="text-sm font-semibold text-slate-800">Recommended next steps</h3><ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{(report.recommendations ?? []).map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                </div>
              </div>
              {report.evidence?.length > 0 && <div className="mt-4"><h3 className="text-sm font-semibold text-slate-800">Transcript evidence</h3><div className="mt-2 space-y-2">{report.evidence.slice(0, 4).map((item, index) => <blockquote key={index} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="font-semibold text-slate-700">{labels[item.competency] ?? item.competency}</p><p className="mt-1 italic text-slate-600">“{item.quote}”</p><p className="mt-1 text-slate-500">{item.interpretation}</p></blockquote>)}</div></div>}
              {(report.recording || report.presence_scores) && <details className="mt-4 rounded-xl border border-violet-200 p-3"><summary className="cursor-pointer text-sm font-semibold text-violet-800">Video and on-camera analysis</summary><div className="mt-3"><VideoReport interviewId={report.interview_id} mode={((Array.isArray(report.interview_sessions) ? report.interview_sessions[0] : report.interview_sessions) as { media_mode?: string } | null)?.media_mode ?? "audio"} presence={report.presence_scores} overall={report.presence_overall} recording={report.recording} hasReport /></div></details>}
              <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-400">Practice feedback only · Not a hiring decision · Report version {report.assessment_version}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
