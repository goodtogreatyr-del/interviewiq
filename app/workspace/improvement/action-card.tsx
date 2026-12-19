"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ClipboardCopy, GraduationCap, Lightbulb, Mail, NotebookPen, Sparkles, X } from "lucide-react";

export type ActionCardProps = {
  college: string;
  group: string;
  groupKind: string;
  skill: string;
  priority: "High" | "Medium";
  weakPct: number;
  students: number;
  ai: boolean;
  diagnosis: string;
  session: string;
  practice: string;
  faculty: string;
};

function firstSentence(text: string) {
  const m = text.match(/^.*?[.!?](\s|$)/);
  const s = (m ? m[0] : text).trim();
  return s.length > 150 ? `${s.slice(0, 147)}…` : s;
}

export default function ActionCard(props: ActionCardProps) {
  const { college, group, groupKind, skill, priority, weakPct, students, ai, diagnosis, session, practice, faculty } = props;
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const high = priority === "High";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open]);

  const subject = `Improvement session: ${skill} for ${group} (${college})`;
  const text = [
    `Hello,`,
    ``,
    `After the latest mock interviews at ${college}, here is the suggested improvement session for the ${group} ${groupKind}.`,
    ``,
    `SKILL: ${skill} (${weakPct}% of students scored below 60)`,
    ``,
    ai ? `WHAT WENT WRONG:\n${diagnosis}` : `FOCUS:\n${diagnosis}`,
    ``,
    ai ? `SESSION PLAN:\n${session}` : null,
    ai ? `` : null,
    ai ? `STUDENT TASK (next 7 days):\n${practice}` : null,
    ai ? `` : null,
    ai ? `BEST LED BY:\n${faculty}` : null,
    ai ? `` : null,
    `Regards,`,
    `Placement Cell, ${college}`,
  ].filter((l): l is string => l !== null).join("\n");

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const mailto = `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${text}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: user can still use the email button */ }
  }

  return (
    <>
      <li className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">{skill}</p>
            <p className="mt-0.5 text-xs text-slate-500">{weakPct}% of {students === 1 ? "the student" : `${students} students`} scored below 60</p>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${high ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>{priority} priority</span>
        </div>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
          <div className={`h-full rounded-full ${high ? "bg-rose-500" : "bg-amber-500"}`} style={{ width: `${Math.max(4, Math.min(100, weakPct))}%` }} />
        </div>
        <p className="mt-2.5 line-clamp-2 text-sm leading-5 text-slate-600">{ai ? firstSentence(diagnosis) : diagnosis}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          {ai ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600"><Sparkles size={12} /> AI plan from interviews</span>
          ) : (
            <span className="text-[11px] font-semibold text-slate-400">General suggestion</span>
          )}
          <button type="button" onClick={() => setOpen(true)} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
            {ai ? "View action plan" : "View suggestion"} <span aria-hidden="true">→</span>
          </button>
        </div>
      </li>

      {open && (
        <div className="fixed inset-0 z-[9999] flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label={`Action plan: ${skill} for ${group}`} className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{groupKind} · {group}</p>
                <h3 className="mt-0.5 text-lg font-extrabold text-slate-900">{skill}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${high ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>{priority} priority · {weakPct}% weak</span>
                  {ai && <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700"><Sparkles size={12} /> AI plan from interviews</span>}
                </div>
              </div>
              <button ref={closeRef} type="button" onClick={() => setOpen(false)} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"><X size={18} /></button>
            </div>

            <div className="space-y-3 overflow-y-auto px-5 py-5 sm:px-6">
              <section className="rounded-2xl bg-rose-50 p-4">
                <h4 className="flex items-center gap-2 text-sm font-bold text-rose-800"><AlertTriangle size={16} /> {ai ? "What went wrong" : "Focus area"}</h4>
                <p className="mt-1.5 text-sm leading-6 text-rose-900/90">{diagnosis}</p>
              </section>
              {ai && (
                <>
                  <section className="rounded-2xl bg-indigo-50 p-4">
                    <h4 className="flex items-center gap-2 text-sm font-bold text-indigo-800"><Lightbulb size={16} /> Session plan</h4>
                    <p className="mt-1.5 text-sm leading-6 text-indigo-950/90">{session}</p>
                  </section>
                  <section className="rounded-2xl bg-emerald-50 p-4">
                    <h4 className="flex items-center gap-2 text-sm font-bold text-emerald-800"><NotebookPen size={16} /> Student task · next 7 days</h4>
                    <p className="mt-1.5 text-sm leading-6 text-emerald-950/90">{practice}</p>
                  </section>
                  <section className="rounded-2xl bg-amber-50 p-4">
                    <h4 className="flex items-center gap-2 text-sm font-bold text-amber-800"><GraduationCap size={16} /> Best led by</h4>
                    <p className="mt-1.5 text-sm leading-6 text-amber-950/90">{faculty}</p>
                  </section>
                </>
              )}
              {!ai && <p className="text-xs leading-5 text-slate-500">This is a general suggestion. Use “Generate AI action plan” on the page for a plan written from this group&apos;s actual interviews.</p>}
            </div>

            <div className="border-t border-slate-100 bg-slate-50 px-5 py-4 sm:px-6">
              <label htmlFor={`fac-${group}-${skill}`} className="text-xs font-semibold text-slate-600">Send this plan to a faculty member</label>
              <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                <input
                  id={`fac-${group}-${skill}`}
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="faculty@college.edu"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                />
                <a
                  href={emailOk ? mailto : undefined}
                  aria-disabled={!emailOk}
                  onClick={(e) => { if (!emailOk) e.preventDefault(); }}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white ${emailOk ? "bg-indigo-600 hover:bg-indigo-700" : "cursor-not-allowed bg-slate-300"}`}
                >
                  <Mail size={16} /> Send by email
                </a>
                <button type="button" onClick={copy} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  {copied ? <Check size={16} className="text-emerald-600" /> : <ClipboardCopy size={16} />} {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">Opens your email app with the plan already written, so you can review and press send.</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
