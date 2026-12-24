"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

type DomainContext = { specialization?: string; industry?: string; specialization_other?: string; industry_other?: string; target_role?: string; target_company?: string };
type PendingSession = {
  id: string;
  interview_context: DomainContext | null;
  started_at: string;
  completed_at: string | null;
};

function contextLabel(context: DomainContext | null) {
  const target = context?.target_role ? ` · ${context.target_role}${context.target_company ? ` at ${context.target_company}` : ""}` : "";
  const domain = context?.specialization === "Other" && context.specialization_other ? context.specialization_other : (context?.specialization ?? "MBA");
  const industry = context?.industry === "Other" && context.industry_other ? context.industry_other : (context?.industry ?? "Industry not specified");
  return `${domain} · ${industry}${target}`;
}

export default function PendingDomainReports() {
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

  // finished reports live in "My reports"; this shows only what still needs a report
  if (!visiblePending.length && !error) return null;
  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {!loading && visiblePending.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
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
    </section>
  );
}
