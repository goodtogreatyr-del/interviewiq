"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, BookOpen, BriefcaseBusiness, CheckCircle2, Clock3, GraduationCap, Sparkles } from "lucide-react";
import HrVoiceInterview from "./hr-voice-interview";
import HrReportHistory from "./hr-report-history";
import DomainVoiceInterview from "./domain-voice-interview";
import DomainReportHistory from "./domain-report-history";

export default function StudentPortal() {
  const [track, setTrack] = useState<"hr" | "domain">("hr");
  const [specialization, setSpecialization] = useState("Finance");
  const [industry, setIndustry] = useState("Banking");
  const [consentAccepted, setConsentAccepted] = useState(false);

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-5 py-8 md:px-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-indigo-600"><ArrowLeft size={16} /> Placement dashboard</Link>
        <header className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={23} /></div><div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><div className="text-xs text-slate-400">Student interview practice</div></div></div>
          <div className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600">MBA Student workspace</div>
        </header>

        <section className="mt-10 rounded-3xl bg-slate-900 p-7 text-white md:p-10">
          <div className="max-w-2xl"><div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-indigo-200"><Sparkles size={14} /> Your placement preparation space</div><h1 className="mt-5 text-3xl font-bold tracking-tight md:text-4xl">Build confidence. Practice with purpose.</h1><p className="mt-4 text-sm leading-6 text-slate-300">Practice professional interviews in English, receive structured feedback, and identify the skills you can strengthen before placement season.</p></div>
        </section>

        <section className="mt-8">
          <div className="mb-4"><h2 className="text-xl font-bold text-slate-900">Choose your interview</h2><p className="mt-1 text-sm text-slate-500">Choose a practice track to begin your interview.</p></div>
          <div className="grid gap-4 md:grid-cols-2">
            <button onClick={() => setTrack("hr")} aria-pressed={track === "hr"} className={`rounded-2xl border bg-white p-6 text-left shadow-sm transition ${track === "hr" ? "border-indigo-500 ring-2 ring-indigo-100" : "border-slate-200 hover:border-indigo-200"}`}><div className="flex items-center justify-between"><div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><BriefcaseBusiness size={21} /></div>{track === "hr" && <CheckCircle2 className="text-indigo-600" size={20} />}</div><h3 className="mt-5 text-lg font-bold text-slate-900">HR Interview</h3><p className="mt-2 text-sm leading-6 text-slate-500">Self-introduction, strengths, teamwork, leadership, conflict resolution, and career goals.</p><div className="mt-5 flex items-center gap-4 text-xs font-medium text-slate-400"><span className="flex items-center gap-1"><Clock3 size={14} /> 15–20 min</span><span className="flex items-center gap-1"><BookOpen size={14} /> Behavioral</span></div></button>
            <button onClick={() => setTrack("domain")} aria-pressed={track === "domain"} className={`rounded-2xl border bg-white p-6 text-left shadow-sm transition ${track === "domain" ? "border-indigo-500 ring-2 ring-indigo-100" : "border-slate-200 hover:border-indigo-200"}`}><div className="flex items-center justify-between"><div className="grid h-11 w-11 place-items-center rounded-xl bg-violet-50 text-violet-600"><BookOpen size={21} /></div>{track === "domain" && <CheckCircle2 className="text-indigo-600" size={20} />}</div><h3 className="mt-5 text-lg font-bold text-slate-900">Domain Interview</h3><p className="mt-2 text-sm leading-6 text-slate-500">Specialization and industry-focused questions covering concepts, business cases, analytical reasoning, and commercial judgment.</p><div className="mt-5 flex items-center gap-4 text-xs font-medium text-slate-400"><span className="flex items-center gap-1"><Clock3 size={14} /> 20–25 min</span><span className="flex items-center gap-1"><BookOpen size={14} /> Applied business knowledge</span></div></button>
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-start gap-3">
            <input id="interview-consent" type="checkbox" checked={consentAccepted} onChange={(event) => setConsentAccepted(event.target.checked)} className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
            <div>
              <label htmlFor="interview-consent" className="text-sm font-semibold text-slate-900">Consent to interview audio processing and report storage</label>
              <p className="mt-2 text-sm leading-6 text-slate-600">The voice service processes your live audio to conduct the interview. INTERVIEWIQ stores the text transcript and practice assessment in your college workspace. Authorized college placement personnel may access records according to their assigned permissions and your institution’s policies. You can stop the interview at any time. These assessments support practice and are not hiring decisions.</p>
              <p className="mt-2 text-xs leading-5 text-slate-400">Please review your institution’s privacy notice and retention rules before continuing. Your consent is recorded with each interview session.</p>
            </div>
          </div>
        </section>

        {track === "domain" && <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <div><label htmlFor="specialization" className="text-sm font-semibold text-slate-800">MBA specialization</label><select id="specialization" value={specialization} onChange={(event) => setSpecialization(event.target.value)} className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500"><option>Finance</option><option>Marketing</option><option>Sales &amp; Distribution</option><option>Human Resources</option><option>Operations</option><option>Business Analytics</option><option>Strategy & Consulting</option></select></div>
            <div><label htmlFor="industry" className="text-sm font-semibold text-slate-800">Industry track</label><select id="industry" value={industry} onChange={(event) => setIndustry(event.target.value)} className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500"><option>Banking</option><option>FMCG</option><option>Information Technology</option><option>E-commerce</option><option>Manufacturing</option><option>Consulting</option></select></div>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-400">Your chosen specialization and industry are saved with this practice session so the assessment uses the correct context.</p>
        </section>}

        {track === "hr" ? <><HrVoiceInterview consentAccepted={consentAccepted} /><HrReportHistory /></> : <><DomainVoiceInterview specialization={specialization} industry={industry} consentAccepted={consentAccepted} /><DomainReportHistory /></>}

        <footer className="mt-8 text-center text-xs text-slate-400">INTERVIEWIQ · Student practice workspace</footer>
      </div>
    </main>
  );
}
