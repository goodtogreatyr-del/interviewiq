"use client";

import Link from "next/link";
import QuotaBanner from "./quota-banner";
import { useEffect, useState } from "react";
import { BarChart3, Mic, ArrowLeft, BookOpen, BriefcaseBusiness, CheckCircle2, Clock3, GraduationCap, Sparkles } from "lucide-react";
import HrVoiceInterview from "./hr-voice-interview";
import DomainVoiceInterview from "./domain-voice-interview";
import DomainReportHistory from "./domain-report-history";
import HowItWorks from "./how-it-works";
import ReportExplorer from "@/components/reports/report-explorer";
import GrowthDashboard from "./growth-dashboard";

export default function StudentPortal() {
  const [view, setView] = useState<"practise" | "reports">("practise");
  const [newReport, setNewReport] = useState(false);

  useEffect(() => {
    const saved = () => setNewReport(true);
    const practise = () => { setView("practise"); window.setTimeout(() => document.getElementById("student-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40); };
    window.addEventListener("interviewiq:go-practise", practise);
    window.addEventListener("interviewiq:hr-report-saved", saved);
    window.addEventListener("interviewiq:domain-report-saved", saved);
    return () => {
      window.removeEventListener("interviewiq:go-practise", practise);
      window.removeEventListener("interviewiq:hr-report-saved", saved);
      window.removeEventListener("interviewiq:domain-report-saved", saved);
    };
  }, []);

  function show(next: "practise" | "reports") {
    setView(next);
    if (next === "reports") setNewReport(false);
    window.setTimeout(() => document.getElementById("student-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  const [track, setTrack] = useState<"hr" | "domain">("hr");
  const [specialization, setSpecialization] = useState("");
  const [industry, setIndustry] = useState("");
  const [specializationOther, setSpecializationOther] = useState("");
  const [industryOther, setIndustryOther] = useState("");
  const [practiceMode, setPracticeMode] = useState<"standard" | "company_role" | "job_description">("standard");
  const [targetCompany, setTargetCompany] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const trimmedRole = targetRole.trim();
  const trimmedCompany = targetCompany.trim();
  const trimmedJd = jobDescription.trim();
  const targetedProblem =
    !specialization ? "Choose your domain to start." :
    specialization === "Other" && specializationOther.trim().length < 2 ? "Mention your domain to start." :
    !industry ? "Choose your industry track to start." :
    industry === "Other" && industryOther.trim().length < 2 ? "Mention your industry to start." :
    practiceMode === "standard" ? "" :
    trimmedRole.length < 2 ? "Enter the role you are preparing for to start." :
    practiceMode === "company_role" && trimmedCompany.length < 2 ? "Enter the company you are preparing for to start." :
    practiceMode === "job_description" && trimmedJd.length < 150 ? "Paste the job description (at least 150 characters) to start." : "";

  const domainBad = !specialization;
  const domainOtherBad = specialization === "Other" && specializationOther.trim().length < 2;
  const industryBad = !industry;
  const industryOtherBad = industry === "Other" && industryOther.trim().length < 2;
  const roleBad = practiceMode !== "standard" && trimmedRole.length < 2;
  const companyBad = practiceMode === "company_role" && trimmedCompany.length < 2;
  const jdBad = practiceMode === "job_description" && trimmedJd.length < 150;
  const consentBad = !consentAccepted;
  const border = (bad: boolean) => (showErrors && bad ? "border-rose-400 ring-2 ring-rose-100" : "border-slate-200");
  const fieldError = (bad: boolean, message: string) => (showErrors && bad ? <p role="alert" className="mt-1.5 text-xs font-semibold text-rose-600">{message}</p> : null);

  function handleBlockedStart() {
    setShowErrors(true);
    const missing: Array<[boolean, string]> = [[consentBad, "interview-consent"]];
    if (track === "domain") {
      missing.push([domainBad, "specialization"], [domainOtherBad, "specialization-other"], [industryBad, "industry"], [industryOtherBad, "industry-other"], [roleBad, "target-role"], [companyBad, "target-company"], [jdBad, "job-description"]);
    }
    const first = missing.find(([bad]) => bad);
    if (!first) return;
    window.setTimeout(() => {
      const element = document.getElementById(first[1]);
      element?.scrollIntoView({ behavior: "smooth", block: "center" });
      element?.focus({ preventScroll: true });
    }, 60);
  }

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-5 py-8 md:px-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-indigo-600"><ArrowLeft size={16} /> All apps</Link>
        <header className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={23} /></div><div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><div className="text-xs text-slate-400">Student interview practice</div></div></div>
          <div className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600">MBA Student workspace</div>
        </header>

        <section className="mt-10 rounded-3xl bg-slate-900 p-7 text-white md:p-10">
          <div className="max-w-2xl"><div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-indigo-200"><Sparkles size={14} /> Your placement preparation space</div><h1 className="mt-5 text-3xl font-bold tracking-tight md:text-4xl">Build confidence. Practice with purpose.</h1><p className="mt-4 text-sm leading-6 text-slate-300">Practice professional interviews in English, receive structured feedback, and identify the skills you can strengthen before placement season.</p></div>
        </section>

        <div id="student-tabs" role="tablist" aria-label="Student workspace" className="mt-8 grid scroll-mt-4 grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
          {([["practise", "Practise", Mic], ["reports", "My reports", BarChart3]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => show(id)} className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold ${view === id ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}><Icon size={17} /> {label}{id === "reports" && newReport && <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] text-white">New</span>}</button>
          ))}
        </div>

        <div className={view === "reports" ? "mt-6 space-y-6" : "hidden"}>
          <ReportExplorer heading="My reports" note="See the overall picture first, then open any interview. Everything reads from oldest to latest. Each tab shows only its own interviews and growth."
            growth={(tab, domain) => <GrowthDashboard track={tab} domain={domain} />} />
        </div>

        <div className={view === "practise" ? "" : "hidden"}>

        <section className="mt-8">
          <div className="mb-4"><h2 className="text-xl font-bold text-slate-900">Choose your interview</h2><p className="mt-1 text-sm text-slate-500">Choose a practice track to begin your interview.</p></div>
          <div className="grid gap-4 md:grid-cols-2">
            <button onClick={() => setTrack("hr")} aria-pressed={track === "hr"} className={`rounded-2xl border bg-white p-6 text-left shadow-sm transition ${track === "hr" ? "border-indigo-500 ring-2 ring-indigo-100" : "border-slate-200 hover:border-indigo-200"}`}><div className="flex items-center justify-between"><div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><BriefcaseBusiness size={21} /></div>{track === "hr" && <CheckCircle2 className="text-indigo-600" size={20} />}</div><h3 className="mt-5 text-lg font-bold text-slate-900">HR Interview</h3><p className="mt-2 text-sm leading-6 text-slate-500">Self-introduction, strengths, teamwork, leadership, conflict resolution, and career goals.</p><div className="mt-5 flex items-center gap-4 text-xs font-medium text-slate-400"><span className="flex items-center gap-1"><Clock3 size={14} /> 15–20 min</span><span className="flex items-center gap-1"><BookOpen size={14} /> Behavioral</span></div></button>
            <button onClick={() => setTrack("domain")} aria-pressed={track === "domain"} className={`rounded-2xl border bg-white p-6 text-left shadow-sm transition ${track === "domain" ? "border-indigo-500 ring-2 ring-indigo-100" : "border-slate-200 hover:border-indigo-200"}`}><div className="flex items-center justify-between"><div className="grid h-11 w-11 place-items-center rounded-xl bg-violet-50 text-violet-600"><BookOpen size={21} /></div>{track === "domain" && <CheckCircle2 className="text-indigo-600" size={20} />}</div><h3 className="mt-5 text-lg font-bold text-slate-900">Domain Interview</h3><p className="mt-2 text-sm leading-6 text-slate-500">Specialization and industry-focused questions covering concepts, business cases, analytical reasoning, and commercial judgment.</p><div className="mt-5 flex items-center gap-4 text-xs font-medium text-slate-400"><span className="flex items-center gap-1"><Clock3 size={14} /> 20–25 min</span><span className="flex items-center gap-1"><BookOpen size={14} /> Applied business knowledge</span></div></button>
          </div>
        </section>

        <section className={`mt-6 rounded-2xl border bg-white p-6 ${showErrors && consentBad ? "border-rose-400 ring-2 ring-rose-100" : "border-slate-200"}`}>
          <div className="flex items-start gap-3">
            <input id="interview-consent" type="checkbox" checked={consentAccepted} onChange={(event) => setConsentAccepted(event.target.checked)} className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
            <div>
              <label htmlFor="interview-consent" className="text-sm font-semibold text-slate-900">Consent to interview audio processing and report storage</label>
              <p className="mt-2 text-sm leading-6 text-slate-600">The voice service processes your live audio to conduct the interview. INTERVIEWIQ stores the text transcript and practice assessment in your college workspace. Authorized college placement personnel may access records according to their assigned permissions and your institution’s policies. You can stop the interview at any time. These assessments support practice and are not hiring decisions.</p>
              <p className="mt-2 text-xs leading-5 text-slate-400">Please review your institution’s privacy notice and retention rules before continuing. Your consent is recorded with each interview session.</p>
              {fieldError(consentBad, "Please tick this consent box to start your interview.")}
            </div>
          </div>
        </section>

        {track === "domain" && <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <div><label htmlFor="specialization" className="text-sm font-semibold text-slate-800">Domain <span className="text-rose-600">*</span></label><select id="specialization" required value={specialization} onChange={(event) => setSpecialization(event.target.value)} className={`mt-3 w-full rounded-xl border ${border(domainBad)} bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500`}><option value="" disabled>Select domain…</option><option>Finance</option><option>Marketing</option><option>Sales &amp; Distribution</option><option>Human Resources</option><option>Operations</option><option>Business Analytics</option><option>Strategy &amp; Consulting</option><option>Other</option></select>
              {fieldError(domainBad, "Please choose your domain.")}
              {specialization === "Other" && <div className="mt-3"><label htmlFor="specialization-other" className="text-xs font-semibold text-slate-700">Mention your domain <span className="text-rose-600">*</span></label><input id="specialization-other" required minLength={2} maxLength={60} value={specializationOther} onChange={(event) => setSpecializationOther(event.target.value)} placeholder="e.g. Supply Chain Analytics" className={`mt-2 w-full rounded-xl border ${border(domainOtherBad)} bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500`} /></div>}</div>
            <div><label htmlFor="industry" className="text-sm font-semibold text-slate-800">Industry track <span className="text-rose-600">*</span></label><select id="industry" required value={industry} onChange={(event) => setIndustry(event.target.value)} className={`mt-3 w-full rounded-xl border ${border(industryBad)} bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500`}><option value="" disabled>Select industry…</option><option>Banking</option><option>FMCG</option><option>Information Technology</option><option>E-commerce</option><option>Manufacturing</option><option>Consulting</option><option>Other</option></select>
              {fieldError(industryBad, "Please choose your industry track.")}
              {industry === "Other" && <div className="mt-3"><label htmlFor="industry-other" className="text-xs font-semibold text-slate-700">Mention your industry <span className="text-rose-600">*</span></label><input id="industry-other" required minLength={2} maxLength={60} value={industryOther} onChange={(event) => setIndustryOther(event.target.value)} placeholder="e.g. Renewable Energy" className={`mt-2 w-full rounded-xl border ${border(industryOtherBad)} bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500`} /></div>}</div>
          </div>
          <div className="mt-5">
            <label htmlFor="practice-mode" className="text-sm font-semibold text-slate-800">Practice style</label>
            <select id="practice-mode" value={practiceMode} onChange={(event) => setPracticeMode(event.target.value as "standard" | "company_role" | "job_description")} className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500">
              <option value="standard">General domain practice</option>
              <option value="company_role">Prepare for a company and role</option>
              <option value="job_description">Prepare from a job description</option>
            </select>
          </div>
          {practiceMode !== "standard" && <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="target-role" className="text-sm font-semibold text-slate-800">Role you are preparing for <span className="text-rose-600">*</span></label>
              <input id="target-role" required maxLength={100} value={targetRole} onChange={(event) => setTargetRole(event.target.value)} placeholder="e.g. Management Trainee - Sales" className={`mt-3 w-full rounded-xl border ${border(roleBad)} bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500`} />
              {fieldError(roleBad, "Please enter the role you are preparing for.")}
              <p className="mt-1 text-xs text-slate-400">Required. The interview is built around this role.</p>
            </div>
            <div>
              <label htmlFor="target-company" className="text-sm font-semibold text-slate-800">Company{practiceMode === "company_role" ? <span className="text-rose-600"> *</span> : " (optional)"}</label>
              <input id="target-company" maxLength={100} value={targetCompany} onChange={(event) => setTargetCompany(event.target.value)} placeholder="e.g. Hindustan Unilever" className={`mt-3 w-full rounded-xl border ${border(companyBad)} bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500`} />
            </div>
          </div>}
          {practiceMode === "job_description" && <div className="mt-4">
            <label htmlFor="job-description" className="text-sm font-semibold text-slate-800">Job description <span className="text-rose-600">*</span></label>
            <textarea id="job-description" rows={8} maxLength={6000} value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} placeholder="Paste the full job description here (responsibilities, skills, requirements)." className={`mt-3 w-full rounded-xl border ${border(jdBad)} bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-indigo-500`} />
            <p className="mt-1 text-xs text-slate-400">{jobDescription.trim().length} / 6000 characters · at least 150 needed. Do not paste confidential or personal information.</p>
          </div>}
          {showErrors && targetedProblem && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{targetedProblem}</p>}
          <p className="mt-3 text-xs leading-5 text-slate-400">Your chosen domain, industry{practiceMode === "standard" ? "" : ", role and company"} are saved with this practice session so the assessment uses the correct context.</p>
        </section>}

        <HowItWorks />
        <QuotaBanner track={track} />

        {track === "hr" ? <><HrVoiceInterview consentAccepted={consentAccepted} onBlockedStart={handleBlockedStart} /></> : <><DomainVoiceInterview specialization={specialization} industry={industry} specializationOther={specializationOther.trim()} industryOther={industryOther.trim()} practiceMode={practiceMode} targetRole={trimmedRole} targetCompany={trimmedCompany} jobDescription={trimmedJd} targetedReady={!targetedProblem} consentAccepted={consentAccepted} onBlockedStart={handleBlockedStart} /><DomainReportHistory /></>}

        {newReport && <p role="status" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">Your report is saved. <button type="button" onClick={() => show("reports")} className="rounded-xl bg-emerald-600 px-4 py-2 text-white hover:bg-emerald-700">Compare it in My reports</button></p>}
        </div>

        <footer className="mt-8 text-center text-xs text-slate-400">INTERVIEWIQ · Student practice workspace</footer>
      </div>
    </main>
  );
}
