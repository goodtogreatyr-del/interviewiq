"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Download, Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { checksOf, EMPTY_EDUCATION, EMPTY_WORK, fileName, isFresher, linesOf, skillList, type ResumeContent, type Work } from "@/lib/resume/content";
import { subjectsFor } from "@/lib/resume/coursework";
import { buildResumePdf } from "@/lib/resume/pdf";
import { knownIn } from "@/lib/resume/truth";
import KeywordCheck from "../keyword-check";

const STEPS = ["About you", "Education", "Work and projects", "Skills and extras", "Check and download"];
const input = "mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
const label = "block text-sm font-semibold text-slate-700";
const hint = "mt-1 block text-xs font-normal leading-5 text-slate-500";
type Text = Exclude<{ [K in keyof ResumeContent]: ResumeContent[K] extends string ? K : never }[keyof ResumeContent], never>;

export default function ResumeEditor({ id, role, keywords, initial, back, startStep }: { id: string; role: string; keywords: { words: string[]; jobs: number }; initial: ResumeContent; back: string | null; startStep?: number }) {
  const [c, setC] = useState(initial);
  const [step, setStep] = useState(startStep ?? 0);
  // opens where the student stopped last time, on this device
  const stepKey = `resume-step-${id}`;
  useEffect(() => { if (startStep !== undefined) return; try { const n = Number(localStorage.getItem(stepKey)); if (n > 0 && n < STEPS.length) setStep(n); } catch { /* storage off */ } }, [stepKey, startStep]);
  const [status, setStatus] = useState<"saved" | "saving" | "error">("saved");
  const [peek, setPeek] = useState(false);
  const latest = useRef(initial);
  const stored = useRef(JSON.stringify(initial));
  const running = useRef<Promise<boolean> | null>(null);

  // Saves whatever is newest. A second call while one is running waits and then saves the later text.
  const save = useCallback(async (): Promise<boolean> => {
    if (running.current) await running.current;
    const text = JSON.stringify(latest.current);
    if (text === stored.current) { setStatus("saved"); return true; }
    setStatus("saving");
    running.current = (async () => {
      const { data, error } = await createClient().from("student_resumes").update({ content: latest.current }).eq("id", id).select("id");
      if (error || !data?.length) { setStatus("error"); return false; }
      stored.current = text;
      setStatus(JSON.stringify(latest.current) === text ? "saved" : "saving");
      return true;
    })();
    const ok = await running.current;
    running.current = null;
    return ok;
  }, [id]);

  useEffect(() => {
    latest.current = c;
    if (JSON.stringify(c) === stored.current) return;
    setStatus("saving");
    const t = window.setTimeout(() => void save(), 900);
    return () => window.clearTimeout(t);
  }, [c, save]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (JSON.stringify(latest.current) !== stored.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); if (JSON.stringify(latest.current) !== stored.current) void save(); };
  }, [save]);

  const set = (key: Text, value: string) => setC((v) => ({ ...v, [key]: value }));
  const patch = <K extends "education" | "experience" | "projects">(key: K, i: number, change: Partial<ResumeContent[K][number]>) => setC((v) => ({ ...v, [key]: v[key].map((x, n) => (n === i ? { ...x, ...change } : x)) }));
  const drop = (key: "education" | "experience" | "projects", i: number) => setC((v) => ({ ...v, [key]: v[key].filter((_, n) => n !== i) }));
  const go = (n: number) => { setStep(n); try { localStorage.setItem(stepKey, String(n)); } catch { /* storage off */ } void save(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const applyKeywords = async (next: ResumeContent) => { latest.current = next; setC(next); return save(); };
  async function download(format: "pdf" | "docx") { if (await save()) window.location.assign(`/api/resumes/${id}?format=${format}`); }

  const pages = useMemo(() => buildResumePdf(c, role).pages, [c, role]);
  const checks = useMemo(() => checksOf(c, role, pages), [c, role, pages]);
  const subjects = useMemo(() => subjectsFor(role), [role]);
  // headline: the job title, then up to 3 of the role's keywords that the resume already shows
  const suggested = [role, ...keywords.words.filter((w) => knownIn(w, `${c.skills} ${c.coursework}`)).slice(0, 3)].join(" | ");
  const whole = useMemo(() => linesOf(c).map((l) => l.text).join("\n"), [c]);
  const present = keywords.words.filter((w) => knownIn(w, whole));
  const absent = keywords.words.filter((w) => !present.includes(w));
  const enough = Math.min(6, Math.ceil(keywords.words.length / 2));
  const left = checks.filter((x) => !x.ok).length + (present.length < enough ? 1 : 0);

  const field = (key: Text, title: string, placeholder: string, max: number, type = "text") => <label className={label}>{title}<input type={type} value={c[key]} maxLength={max} placeholder={placeholder} onChange={(e) => set(key, e.target.value)} className={input} /></label>;
  const works = (key: "experience" | "projects", one: string, titleHint: string, orgLabel: string) => (
    <div className="space-y-4">
      {c[key].map((w: Work, i) => (
        <fieldset key={i} className="rounded-xl border border-slate-200 p-4"><legend className="sr-only">{one} {i + 1}</legend>
          <div className="mb-2 flex items-center justify-between"><b className="text-sm text-slate-900">{one} {i + 1}</b><button type="button" onClick={() => drop(key, i)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-700"><Trash2 size={13} /> Remove</button></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>{key === "projects" ? "Project name" : "Your role"}<input value={w.title} maxLength={120} placeholder={titleHint} onChange={(e) => patch(key, i, { title: e.target.value })} className={input} /></label>
            <label className={label}>{orgLabel}<input value={w.org} maxLength={120} onChange={(e) => patch(key, i, { org: e.target.value })} className={input} /></label>
            <label className={`${label} sm:col-span-2`}>Dates<input value={w.dates} maxLength={40} placeholder="May 2026 - July 2026" onChange={(e) => patch(key, i, { dates: e.target.value })} className={`${input} sm:max-w-xs`} /></label>
            <label className={`${label} sm:col-span-2`}>What you did<textarea value={w.points} maxLength={1500} rows={4} placeholder={"Surveyed 120 shopkeepers in South Delhi about delivery problems\nPrepared the weekly sales report in Excel for 3 areas"} onChange={(e) => patch(key, i, { points: e.target.value })} className={input} /><span className={hint}>One point on each line. Begin with what you did, and add a true number where you can.</span></label>
          </div>
        </fieldset>
      ))}
      {c[key].length < 6 && <button type="button" onClick={() => setC((v) => ({ ...v, [key]: [...v[key], { ...EMPTY_WORK }] }))} className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-400 px-4 py-2.5 text-sm font-semibold text-slate-700"><Plus size={15} /> Add {one.toLowerCase()}</button>}
    </div>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <div className="min-w-0">
        <ol className="flex gap-2 overflow-x-auto pb-2" aria-label="Steps">{STEPS.map((s, i) => <li key={s} className="shrink-0"><button type="button" onClick={() => go(i)} aria-current={i === step ? "step" : undefined} className={`rounded-full border px-3.5 py-2 text-xs font-semibold ${i === step ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-600"}`}>{i + 1}. {s}</button></li>)}</ol>
        <section className="mt-2 rounded-2xl border border-slate-200 bg-white p-4 md:p-6">
          <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-bold text-slate-900">{STEPS[step]}</h2><span role="status" className={`text-xs font-semibold ${status === "error" ? "text-red-700" : "text-slate-500"}`}>{status === "saved" ? "Saved" : status === "saving" ? "Saving…" : <>Not saved. <button type="button" onClick={() => void save()} className="underline">Try again</button></>}</span></div>

          {step === 0 && <div className="grid gap-4 sm:grid-cols-2">
            {field("name", "Full name", "", 80)}{field("phone", "Phone", "98765 43210", 25, "tel")}{field("email", "Email", "", 120, "email")}{field("city", "City", "New Delhi", 60)}
            <div className="sm:col-span-2">{field("linkedin", "LinkedIn link (optional)", "linkedin.com/in/yourname", 160)}</div>
            <label className={`${label} sm:col-span-2`}>Headline<input value={c.headline} maxLength={120} placeholder={suggested} onChange={(e) => set("headline", e.target.value)} className={input} /><span className={hint}>The job title you want, then 2 or 3 skills you really have. Resume software and recruiters read this line first. {c.headline.trim() !== suggested && <button type="button" onClick={() => set("headline", suggested)} className="font-semibold text-indigo-700 underline">Use: {suggested}</button>}</span></label>
            <label className={`${label} sm:col-span-2`}>Summary<textarea value={c.summary} maxLength={700} rows={4} placeholder={`PGDM (Marketing) student seeking a ${role} role, with coursework in ... and a summer internship in ...`} onChange={(e) => set("summary", e.target.value)} className={input} /><span className={hint}>Two or three sentences. Use the words “{role}” once. This is the main part to change for each role.</span></label>
          </div>}

          {step === 1 && <div className="space-y-4">
            <p className="text-sm text-slate-600">Latest first: PGDM, then graduation, then Class 12.</p>
            {c.education.map((e, i) => <fieldset key={i} className="rounded-xl border border-slate-200 p-4"><legend className="sr-only">Education {i + 1}</legend>
              <div className="mb-2 flex items-center justify-between"><b className="text-sm text-slate-900">Education {i + 1}</b><button type="button" onClick={() => drop("education", i)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-700"><Trash2 size={13} /> Remove</button></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>Degree<input value={e.degree} maxLength={120} placeholder="PGDM (Marketing)" onChange={(x) => patch("education", i, { degree: x.target.value })} className={input} /></label>
                <label className={label}>College or school<input value={e.institute} maxLength={160} onChange={(x) => patch("education", i, { institute: x.target.value })} className={input} /></label>
                <label className={label}>Year<input value={e.year} maxLength={30} placeholder="2025 - 2027" onChange={(x) => patch("education", i, { year: x.target.value })} className={input} /></label>
                <label className={label}>Marks (optional)<input value={e.score} maxLength={40} placeholder="7.8 CGPA or 72%" onChange={(x) => patch("education", i, { score: x.target.value })} className={input} /></label>
              </div></fieldset>)}
            {c.education.length < 6 && <button type="button" onClick={() => setC((v) => ({ ...v, education: [...v.education, { ...EMPTY_EDUCATION }] }))} className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-400 px-4 py-2.5 text-sm font-semibold text-slate-700"><Plus size={15} /> Add education</button>}
            <div className="rounded-xl border border-slate-200 p-4">
              <label className={label}>Relevant coursework{isFresher(c) ? "" : " (optional)"}<textarea value={c.coursework} maxLength={500} rows={2} placeholder="Sales and Distribution Management, Consumer Behaviour, Marketing Research" onChange={(e) => set("coursework", e.target.value)} className={input} /><span className={hint}>PGDM subjects you studied that matter for {role}, with a comma between them. Pick 4 to 8. They show what you know when you have little work experience.</span></label>
              <div className="mt-2 flex flex-wrap gap-2">{subjects.filter((x) => !skillList(c.coursework).some((y) => y.toLowerCase() === x.toLowerCase())).slice(0, 14).map((x) => <button key={x} type="button" onClick={() => set("coursework", [...skillList(c.coursework), x].join(", ").slice(0, 500))} className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:border-indigo-600"><Plus size={12} /> {x}</button>)}</div>
            </div>
          </div>}

          {step === 2 && <div className="space-y-8">
            <div><h3 className="mb-3 text-sm font-bold text-slate-900">Jobs and internships</h3>{works("experience", "Job or internship", "Marketing Intern", "Company")}</div>
            <div><h3 className="text-sm font-bold text-slate-900">Projects</h3><p className="mb-3 text-xs leading-5 text-slate-500">No work experience? College projects, live projects and events you ran belong here.</p>{works("projects", "Project", "Market study of cold drinks", "College or company (optional)")}</div>
          </div>}

          {step === 3 && <div className="space-y-5">
            <label className={label}>Skills<textarea value={c.skills} maxLength={700} rows={3} placeholder="Excel, Market research, Negotiation, Canva, Tally" onChange={(e) => set("skills", e.target.value)} className={input} /><span className={hint}>Put a comma between skills. Write only what you could explain in an interview, and use the same words the job uses.</span></label>
            {absent.length > 0 && <KeywordCheck resumeId={id} content={c} forWhat={`${role} jobs`} onApply={applyKeywords} beforeCheck={save} />}
            {absent.length > 0 && <details className="rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer text-sm font-semibold text-slate-800">Or add keywords yourself, without AI</summary><p className="mt-2 text-xs leading-5 text-slate-600">{keywords.jobs ? `Asked for in ${keywords.jobs} real ${role} jobs.` : `Often asked for in ${role} jobs.`} Tap a word to add it. Add only what you really know.</p><div className="mt-2 flex flex-wrap gap-2">{absent.map((w) => <button key={w} type="button" onClick={() => set("skills", [...skillList(c.skills), w].join(", ").slice(0, 700))} className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:border-indigo-600"><Plus size={12} /> {w}</button>)}</div></details>}
            <label className={label}>Certifications (optional)<textarea value={c.certifications} maxLength={1000} rows={3} placeholder="Google Analytics Certification, 2026" onChange={(e) => set("certifications", e.target.value)} className={input} /><span className={hint}>One on each line.</span></label>
            <label className={label}>Achievements and activities (optional)<textarea value={c.achievements} maxLength={1000} rows={3} placeholder="Second place in the inter-college business quiz, 2026" onChange={(e) => set("achievements", e.target.value)} className={input} /><span className={hint}>One on each line.</span></label>
          </div>}

          {step === 4 && <div>
            <ul className="space-y-2">{checks.map((x) => <li key={x.text} className="flex items-start gap-2 text-sm text-slate-700">{x.ok ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" /> : <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-600" />}<span>{x.text}{!x.ok && <button type="button" onClick={() => go(x.step)} className="ml-2 font-semibold text-indigo-700 underline">Fix</button>}</span></li>)}
              <li className="flex items-start gap-2 text-sm text-slate-700">{present.length >= enough ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" /> : <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-600" />}<span>{present.length} of {keywords.words.length} keywords for this role are in your resume{present.length > 0 && `: ${present.slice(0, 8).join(", ")}`}{present.length < enough && <button type="button" onClick={() => go(3)} className="ml-2 font-semibold text-indigo-700 underline">Add the ones you know</button>}</span></li>
</ul>
            <div className="mt-6 flex flex-wrap gap-2"><button type="button" onClick={() => void download("pdf")} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white"><Download size={16} /> Download PDF</button><button type="button" onClick={() => void download("docx")} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700"><Download size={16} /> Download Word</button></div>
            <p className="mt-3 break-words text-xs leading-5 text-slate-500">Your file will be named {fileName(c, role)}. Send the PDF unless the portal asks for Word.</p>
            <Link href={back ?? "/jobs"} className="mt-4 inline-block text-sm font-semibold text-indigo-700">{back ? "Back to the job you were applying to" : "Find jobs for this resume"} →</Link>
          </div>}

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
            {step > 0 ? <button type="button" onClick={() => go(step - 1)} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Back</button> : <span />}
            {step < 4 && <button type="button" onClick={() => go(step + 1)} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white">Next: {STEPS[step + 1]}</button>}
          </div>
        </section>
      </div>

      <div className="min-w-0">
        <button type="button" onClick={() => setPeek(!peek)} aria-expanded={peek} className="mb-3 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 lg:hidden">{peek ? "Hide preview" : "Show preview"}</button>
        <div className={`${peek ? "" : "hidden"} lg:sticky lg:top-6 lg:block`}>
          <p className="mb-2 text-xs font-semibold text-slate-500">Preview · {pages} {pages === 1 ? "page" : "pages"}{left > 0 && ` · ${left} to improve`}</p>
          <div className="max-h-[80vh] overflow-y-auto border border-slate-300 bg-white p-6 text-black shadow-soft" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
            {linesOf(c).map((l, i) => l.kind === "name" ? <p key={i} className="text-lg font-bold">{l.text}</p>
              : l.kind === "headline" ? <p key={i} className="mt-0.5 text-[12px] font-bold">{l.text}</p>
              : l.kind === "heading" ? <p key={i} className="mb-1 mt-3 border-b border-black pb-0.5 text-[11px] font-bold">{l.text}</p>
              : <p key={i} className={`flex justify-between gap-3 text-[11px] leading-[1.45] ${l.kind === "title" ? "mt-1 font-bold" : ""}`}><span className={`min-w-0 break-words ${l.kind === "bullet" ? "relative pl-3 before:absolute before:left-0 before:content-['•']" : ""}`}>{l.text}</span>{l.right && <span className="shrink-0 font-normal">{l.right}</span>}</p>)}
          </div>
        </div>
      </div>
    </div>
  );
}
