"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Circle, Download, ExternalLink, FileText, MinusCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { applyHref, PORTAL_NAMES } from "@/lib/jobs/board";
import { bestResume, missingSkills, sameRole, titleRole, type ResumeRef } from "@/lib/resume/content";

export type QueueJob = { id: string; title: string; company: string; city: string; portal: string; category: string; skills: string[]; applied: boolean };
type State = "todo" | "applied" | "skipped";

export default function ApplyQueue({ jobs, resumes, role, back }: { jobs: QueueJob[]; resumes: ResumeRef[]; role: string; back: string }) {
  // The resume follows the role that was searched. A resume for another role is used only if the student says so.
  const roleResume = role ? resumes.find((r) => sameRole(r.target_role, role)) ?? null : null;
  const match = (j: QueueJob) => (role ? roleResume : bestResume(j, resumes));
  const [ask, setAsk] = useState(Boolean(role) && !roleResume && jobs.some((j) => !j.applied));
  const [other, setOther] = useState(resumes[0]?.id ?? "");
  const [states, setStates] = useState<Record<string, State>>(() => Object.fromEntries(jobs.map((j) => [j.id, j.applied ? "applied" : "todo"])));
  const [at, setAt] = useState<string | null>(() => jobs.find((j) => !j.applied)?.id ?? (jobs.length === 1 ? jobs[0].id : null));
  const [chosen, setChosen] = useState<Record<string, string>>(() => Object.fromEntries(jobs.map((j) => [j.id, match(j)?.id ?? ""])));
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const job = jobs.find((j) => j.id === at) ?? null;
  const applied = jobs.filter((j) => states[j.id] === "applied").length;
  const here = applyHref(jobs.map((j) => j.id), role, back === "/jobs" ? "" : back);

  function next(state: State) {
    if (!job) return;
    const after = { ...states, [job.id]: state };
    setStates(after);
    const i = jobs.indexOf(job);
    setAt([...jobs.slice(i + 1), ...jobs.slice(0, i)].find((j) => after[j.id] === "todo")?.id ?? null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function markApplied() {
    if (!job) return;
    setBusy(true); setError("");
    const { error: failed } = await createClient().rpc("job_mark_applied", { p_job_id: job.id, p_applied: true, ...(chosen[job.id] && { p_resume_id: chosen[job.id] }) });
    setBusy(false);
    if (failed) setError("This was not saved. Check your internet and press the button again."); else next("applied");
  }

  const resume = job ? resumes.find((r) => r.id === chosen[job.id]) ?? null : null;
  const suggested = job ? match(job) : null;
  const missing = job && resume ? missingSkills(job.skills, resume.skills) : [];
  const portal = job ? PORTAL_NAMES[job.portal] ?? "the portal" : "";
  const makeRole = role || (job ? titleRole(job.title.replace(/\(.*?\)/g, "")) : "");
  const makeHref = `/jobs/resumes?role=${encodeURIComponent(makeRole)}&back=${encodeURIComponent(here)}`;
  const useForAll = (id: string) => { setChosen(Object.fromEntries(jobs.map((j) => [j.id, id]))); setAsk(false); };
  const step = "rounded-2xl border border-slate-200 bg-white p-4 md:p-5";

  return (
    <div className={jobs.length > 1 ? "grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]" : ""}>
      {jobs.length > 1 && (
        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-bold text-slate-900">{applied} of {jobs.length} applied</p>
          <span className="mt-2 block h-2 rounded-full bg-slate-200"><span className="block h-2 rounded-full bg-emerald-600" style={{ width: `${(applied / jobs.length) * 100}%` }} /></span>
          <ol className="mt-3 max-h-56 space-y-1 overflow-y-auto lg:max-h-none">
            {jobs.map((j) => { const s = states[j.id]; return (
              <li key={j.id}><button type="button" onClick={() => setAt(j.id)} aria-current={at === j.id ? "step" : undefined} className={`flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left ${at === j.id ? "bg-indigo-50" : "hover:bg-slate-50"}`}>
                {s === "applied" ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" /> : s === "skipped" ? <MinusCircle size={17} className="mt-0.5 shrink-0 text-slate-400" /> : <Circle size={17} className="mt-0.5 shrink-0 text-slate-400" />}
                <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-800">{j.title}</span><span className="block truncate text-xs text-slate-500">{PORTAL_NAMES[j.portal] ?? j.portal} · {s === "applied" ? "Applied" : s === "skipped" ? "Skipped" : j.company}</span></span>
              </button></li>
            ); })}
          </ol>
        </aside>
      )}

      {ask ? (
        <section aria-labelledby="need-resume" className="h-fit rounded-2xl border-2 border-indigo-300 bg-white p-5 md:p-7">
          <FileText size={26} className="text-indigo-600" />
          <h2 id="need-resume" className="mt-3 text-xl font-bold text-slate-900">First, your {role} resume</h2>
          <p className="mt-1 max-w-xl text-sm leading-6 text-slate-600">You searched for {role} jobs, and you have no resume for this role yet. {jobs.length > 1 ? `Make it once and use it for all ${jobs.length} jobs.` : "Make it once and use it for every job of this kind."}</p>
          <Link href={makeHref} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700"><FileText size={16} /> Make my {role} resume</Link>
          <div className="mt-6 border-t border-slate-200 pt-4">
            <p className="text-sm font-semibold text-slate-800">Or go on without a new one</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {resumes.length > 1 && <select aria-label="Resume to use" value={other} onChange={(e) => setOther(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900">{resumes.map((r) => <option key={r.id} value={r.id}>{r.target_role}</option>)}</select>}
              {resumes.length > 0 && <button type="button" onClick={() => useForAll(other)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">{resumes.length > 1 ? "Use this resume" : `Use my ${resumes[0].target_role} resume`}</button>}
              <button type="button" onClick={() => useForAll("")} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">I have my own file</button>
            </div>
          </div>
        </section>
      ) : !job ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <CheckCircle2 size={36} className="mx-auto text-emerald-600" />
          <h2 className="mt-3 text-xl font-bold text-slate-900">{applied === jobs.length ? "All done" : `You applied to ${applied} of ${jobs.length} jobs`}</h2>
          <p className="mt-1 text-sm text-slate-600">{applied === jobs.length ? "Every job in this list is marked as applied." : "Click a skipped job in the list if you want to open it now."}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2"><Link href="/jobs/applications" className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white">See my applications</Link><Link href={back} className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700">Find more jobs</Link></div>
        </section>
      ) : (
        <div className="min-w-0 space-y-4">
          <header><h2 className="text-lg font-bold text-slate-900">{job.title}</h2><p className="text-sm text-slate-600">{job.company} · {job.city} · {portal}</p></header>

          <section className={step}>
            <h3 className="font-bold text-slate-900">1. Get your resume ready</h3>
            {resumes.length === 0 ? (
              <div className="mt-2 text-sm leading-6 text-slate-600"><p>You have no resume here yet. Make one for this role, or go to step 2 if you already have your own file.</p><Link href={makeHref} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white"><FileText size={16} /> Make a resume</Link></div>
            ) : (
              <>
                <label className="mt-3 block text-xs font-semibold text-slate-600">Resume for this job
                  <select value={chosen[job.id]} onChange={(e) => setChosen({ ...chosen, [job.id]: e.target.value })} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 sm:max-w-md"><option value="">I will use my own file</option>{resumes.map((r) => <option key={r.id} value={r.id}>{r.target_role}{suggested?.id === r.id ? (role ? " (made for this role)" : " (best match)") : ""}</option>)}</select>
                </label>
                {resume && <div className="mt-3 flex flex-wrap gap-2"><a href={`/api/resumes/${resume.id}?format=pdf`} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"><Download size={16} /> Download PDF</a><a href={`/api/resumes/${resume.id}?format=docx`} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"><Download size={16} /> Download Word</a></div>}
                {missing.length > 0 && resume && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950">This job asks for <b>{missing.join(", ")}</b>, which your resume does not mention. <Link href={`/jobs/resumes/${resume.id}?back=${encodeURIComponent(here)}`} className="font-semibold underline">Add only what you really know</Link></p>}
                {!suggested && <p className="mt-3 text-sm text-slate-600">You have no {makeRole} resume yet. <Link href={makeHref} className="font-semibold text-indigo-700 underline">Make one for this role</Link></p>}
              </>
            )}
          </section>

          <section className={step}>
            <h3 className="font-bold text-slate-900">2. Apply on {portal}</h3>
            <p className="mt-1 text-sm leading-6 text-slate-600">The job opens in a new tab. Sign in there, upload your resume and press Apply. Some jobs send you to the company&apos;s own website.</p>
            <a href={`/api/jobs/go/${job.id}`} target="_blank" rel="noopener noreferrer" onClick={() => setOpened({ ...opened, [job.id]: true })} className={`mt-3 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ${opened[job.id] ? "border border-slate-300 text-slate-700" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}>{opened[job.id] ? "Open it again" : `Open job on ${portal}`} <ExternalLink size={16} /></a>
          </section>

          <section className={`${step} ${opened[job.id] ? "border-emerald-400 ring-2 ring-emerald-100" : ""}`}>
            <h3 className="font-bold text-slate-900">3. Come back and tell us</h3>
            {states[job.id] === "applied" ? <p className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 size={17} /> You applied to this job.</p> : (
              <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void markApplied()} className={`rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60 ${opened[job.id] ? "bg-emerald-600 text-white hover:bg-emerald-700" : "border border-slate-300 text-slate-700"}`}>{busy ? "Saving…" : "Yes, I applied"}</button><button type="button" disabled={busy} onClick={() => next("skipped")} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Skip this job</button></div>
            )}
            {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
          </section>
        </div>
      )}
    </div>
  );
}
