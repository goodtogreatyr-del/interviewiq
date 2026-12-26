"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, Briefcase, CalendarClock, CheckCircle2, FileText, FileUp, IndianRupee, Loader2, MapPin, PenLine, Search, Send, Sparkles, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import OldResume from "@/app/jobs/resumes/old-resume";
import { OriginBadge } from "@/app/jobs/resumes/resume-list";
import { EMPTY_EDUCATION, jobResumeName, linesOf, toContent, type ResumeContent } from "@/lib/resume/content";
import { CAMPUS_FIELDS, STATUS_NAMES, dayText, isOpen, matchOf, type CampusJob } from "@/lib/campus/shared";

export type MyApplication = { id: string; jobId: string; status: string; at: string; changed: string; resumeId: string | null; file: boolean; cvPath: string | null; cvName: string; phone: string };
export type MyResume = { id: string; role: string; content: ResumeContent; origin: "job_search" | "campus"; campusJobId: string | null; updated: string };
type Tab = "jobs" | "mine" | "insights";

const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100";
const textOf = (c: ResumeContent) => linesOf(c).map((l) => `${l.text} ${l.right ?? ""}`).join(" ");
const tone = (m: number | null) => (m === null ? "bg-slate-100 text-slate-600" : m >= 70 ? "bg-emerald-100 text-emerald-800" : m >= 40 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-700");
const ago = (iso: string | null) => { if (!iso) return ""; const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };

export default function HubClient(props: { studentId: string; collegeId: string; studentName: string; studentEmail: string; collegeName: string; jobs: CampusJob[]; applications: MyApplication[]; resumes: MyResume[]; openApply: string | null; startTab: string | null }) {
  const { jobs, applications, resumes } = props;
  const [tab, setTab] = useState<Tab>((["jobs", "mine", "insights"].includes(props.startTab ?? "") ? props.startTab : "jobs") as Tab);
  const [applying, setApplying] = useState<CampusJob | null>(null);
  useEffect(() => { if (props.openApply) { const j = jobs.find((x) => x.id === props.openApply); if (j) setApplying(j); } }, [props.openApply, jobs]);
  const mine = new Map(applications.filter((a) => a.status !== "withdrawn").map((a) => [a.jobId, a]));
  const open = jobs.filter((j) => isOpen(j));
  const tabs: Array<[Tab, string, React.ReactNode]> = [
    ["jobs", `Open jobs (${open.length})`, <Briefcase key="j" size={16} />],
    ["mine", `My applications (${mine.size})`, <Send key="m" size={16} />],
    ["insights", "My insights", <BarChart3 key="i" size={16} />],
  ];
  return (
    <>
      <div role="tablist" aria-label="Opportunity Hub" className="mt-6 flex flex-wrap gap-2">
        {tabs.map(([id, text, icon]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold ${tab === id ? "bg-violet-600 text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-violet-700 hover:ring-violet-300"}`}>{icon}{text}</button>)}
      </div>
      <div className="mt-5">
        {tab === "jobs" && <JobList jobs={jobs} mine={mine} resumes={resumes} onApply={setApplying} />}
        {tab === "mine" && <MyApplications jobs={jobs} applications={applications} resumes={resumes} onApply={setApplying} />}
        {tab === "insights" && <Insights jobs={jobs} applications={applications} resumes={resumes} />}
      </div>
      {applying && <ApplyDialog {...props} job={applying} previous={mine.get(applying.id) ?? null} onClose={() => setApplying(null)} onDone={() => { setApplying(null); setTab("mine"); }} />}
    </>
  );
}

// ---------- the jobs ----------
function JobList({ jobs, mine, resumes, onApply }: { jobs: CampusJob[]; mine: Map<string, MyApplication>; resumes: MyResume[]; onApply: (j: CampusJob) => void }) {
  const [q, setQ] = useState("");
  const [field, setField] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = jobs.filter((j) => (showClosed || isOpen(j)) && (!field || j.field === field) && words.every((w) => `${j.company} ${j.position} ${j.location} ${j.skills.join(" ")}`.toLowerCase().includes(w)));
  const best = (j: CampusJob) => Math.max(-1, ...resumes.map((r) => matchOf(j.skills, textOf(r.content)) ?? -1));
  const fields = [...new Set(jobs.filter((j) => isOpen(j)).map((j) => j.field))];
  if (!jobs.length) return <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">No jobs yet. When your placement team shares a job, it appears here.</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-soft">
        <label className="relative min-w-[220px] flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><span className="sr-only">Search jobs</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Company, position, city or skill" className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-violet-500" /></label>
        <button type="button" aria-pressed={!field} onClick={() => setField("")} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${!field ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-700"}`}>All fields</button>
        {fields.map((f) => <button key={f} type="button" aria-pressed={field === f} onClick={() => setField(field === f ? "" : f)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${field === f ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-700"}`}>{CAMPUS_FIELDS[f]}</button>)}
        <label className="ml-auto flex items-center gap-2 text-xs font-semibold text-slate-600"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show closed jobs</label>
      </div>
      {list.length === 0 && <p className="text-sm text-slate-500">No job matches. Clear the search or the field.</p>}
      <ul className="grid gap-4">{list.map((j) => {
        const a = mine.get(j.id); const m = best(j); const openNow = isOpen(j);
        const soon = j.apply_by && openNow ? Math.ceil((new Date(`${j.apply_by}T23:59:59+05:30`).getTime() - Date.now()) / 86400000) : null;
        return (
          <li key={j.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold text-slate-900">{j.position}</h2>
                <p className="text-sm font-semibold text-slate-700">{j.company}</p>
                <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  {j.location && <span className="inline-flex items-center gap-1"><MapPin size={13} />{j.location}</span>}
                  {j.salary && <span className="inline-flex items-center gap-1"><IndianRupee size={13} />{j.salary}</span>}
                  <span>{CAMPUS_FIELDS[j.field]} · shared {ago(j.published_at)}</span>
                  {j.apply_by && <span className={`inline-flex items-center gap-1 ${soon !== null && soon <= 3 ? "font-semibold text-rose-700" : ""}`}><CalendarClock size={13} />Apply by {dayText(j.apply_by)}{soon !== null && soon <= 3 ? ` (${soon <= 0 ? "today" : `${soon} ${soon === 1 ? "day" : "days"} left`})` : ""}</span>}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                {m >= 0 && <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tone(m)}`} title="How many of the job's skills your best CV shows">Your best CV: {m}% match</span>}
                {a ? <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"><CheckCircle2 size={16} /> {STATUS_NAMES[a.status]} · {dayText(a.at)}</span>
                  : openNow ? <button type="button" onClick={() => onApply(j)} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-700"><Send size={16} /> Apply</button>
                  : <span className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-500">Applications closed</span>}
              </div>
            </div>
            {j.skills.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{j.skills.map((s) => <span key={s} className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800">{s}</span>)}</div>}
            <button type="button" aria-expanded={openId === j.id} onClick={() => setOpenId(openId === j.id ? null : j.id)} className="mt-3 text-sm font-semibold text-violet-700">{openId === j.id ? "Hide the job description" : "Read the job description"}</button>
            {openId === j.id && <div className="mt-2 whitespace-pre-line rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">{j.description}</div>}
            {a && a.status === "applied" && openNow && <button type="button" onClick={() => onApply(j)} className="mt-3 ml-4 text-sm font-semibold text-slate-600 underline">Change my CV or number</button>}
          </li>
        );
      })}</ul>
    </div>
  );
}

// ---------- applying ----------
function ApplyDialog({ job, previous, resumes, studentId, collegeId, studentName, studentEmail, collegeName, onClose, onDone }: { job: CampusJob; previous: MyApplication | null; resumes: MyResume[]; studentId: string; collegeId: string; studentName: string; studentEmail: string; collegeName: string; onClose: () => void; onDone: () => void }) {
  const router = useRouter();
  const ranked = useMemo(() => resumes.map((r) => ({ r, m: matchOf(job.skills, textOf(r.content)) })).sort((a, b) => Number(b.r.campusJobId === job.id) - Number(a.r.campusJobId === job.id) || (b.m ?? -1) - (a.m ?? -1)), [resumes, job]);
  const madeHere = resumes.find((r) => r.campusJobId === job.id);
  const [choice, setChoice] = useState<string>(previous?.file ? "file" : previous?.resumeId ?? madeHere?.id ?? ranked[0]?.r.id ?? (resumes.length ? "" : "make"));
  const [file, setFile] = useState<File | null>(null);
  const chosen = resumes.find((r) => r.id === choice);
  const [phone, setPhone] = useState(previous?.phone || chosen?.content.phone || ranked[0]?.r.content.phone || "");
  const [note, setNote] = useState("");
  const [making, setMaking] = useState<"ai" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const back = `/opportunities?apply=${job.id}`;
  const tail = `?back=${encodeURIComponent(back)}`;
  const label = `${job.position} at ${job.company}`;

  useEffect(() => { if (chosen?.content.phone && !phone) setPhone(chosen.content.phone); }, [chosen, phone]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy && !making) onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy, making, onClose]);

  async function scratch() {
    setBusy(true); setError("");
    const start = toContent({ name: studentName, email: studentEmail, phone, education: [{ ...EMPTY_EDUCATION, degree: "PGDM", institute: collegeName }] });
    const { data, error: failed } = await createClient().from("student_resumes").insert({ student_id: studentId, college_id: collegeId, target_role: jobResumeName({ title: job.position, company: job.company }), content: start, origin: "campus", campus_job_id: job.id }).select("id").single();
    if (failed || !data) { setBusy(false); setError(failed?.message.includes("up to 12") ? failed.message : failed?.message.includes("uq_student_resumes_role") || failed?.code === "23505" ? "You already have a CV for this job. Choose it above." : "The CV could not be created. Try again."); return; }
    router.push(`/jobs/resumes/${data.id}${tail}`);
  }
  async function submit() {
    setError("");
    if (choice === "make" || choice === "") { setError("Choose a CV, upload your own, or make one for this job first."); return; }
    if (choice === "file" && !file && !previous?.file) { setError("Choose your CV file (PDF)."); return; }
    if (phone.replace(/\D/g, "").length < 10) { setError("Enter your mobile number (10 digits) so the employer can call you."); return; }
    setBusy(true);
    const db = createClient();
    let path: string | null = null;
    let cvName = chosen ? chosen.role : previous?.cvName ?? "";
    if (choice === "file" && file) {
      path = `${collegeId}/${studentId}/${job.id}-${crypto.randomUUID().slice(0, 8)}.pdf`;
      const { error: up } = await db.storage.from("campus-cvs").upload(path, file, { contentType: "application/pdf", upsert: false });
      if (up) { setBusy(false); setError("Your CV file could not be uploaded. Check that it is a PDF under 4 MB and try again."); return; }
      cvName = file.name.slice(0, 160);
    }
    if (choice === "file" && !file && previous?.cvPath) path = previous.cvPath; // keep the file already sent
    const { error: failed } = await db.rpc("campus_apply", { p_job: job.id, p_resume: choice === "file" ? null : choice, p_cv_path: path, p_cv_name: cvName, p_phone: phone, p_note: note });
    setBusy(false);
    if (failed) { setError(failed.message.replace(/^.*?:\s*/, "") || "Your application could not be sent. Try again."); return; }
    router.refresh();
    onDone();
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-3" role="dialog" aria-modal="true" aria-labelledby="apply-title">
      <div className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div><h2 id="apply-title" className="text-lg font-bold text-slate-900">Apply: {job.position}</h2><p className="text-sm text-slate-600">{job.company}{job.location && ` · ${job.location}`}</p></div>
          <button type="button" autoFocus aria-label="Close" onClick={onClose} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>

        {making === "ai" ? (
          <div className="mt-4"><OldResume mine={resumes.map((r) => ({ id: r.id, role: r.role }))} recent={[]} studentId={studentId} collegeId={collegeId} startRole={jobResumeName({ title: job.position, company: job.company })} tail={tail} fixedRole job={{ id: job.id, label, kind: "campus" }} ways={resumes.length ? ["file", "text", "saved"] : ["file", "text"]} onClose={() => setMaking(null)} /></div>
        ) : (
          <>
            <h3 className="mt-5 text-sm font-bold text-slate-900">1 · Which CV should go to {job.company}?</h3>
            <div className="mt-2 space-y-2" role="radiogroup" aria-label="CV">
              {ranked.map(({ r, m }) => (
                <label key={r.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 ${choice === r.id ? "border-violet-600 bg-violet-50" : "border-slate-200 hover:border-slate-300"}`}>
                  <input type="radio" name="cv" className="mt-1" checked={choice === r.id} onChange={() => setChoice(r.id)} />
                  <span className="min-w-0 flex-1"><b className="block text-sm text-slate-900">{r.role}</b><OriginBadge origin={r.origin} /> <a href={`/api/resumes/${r.id}?format=pdf`} className="ml-2 text-xs font-semibold text-violet-700 underline" onClick={(e) => e.stopPropagation()}>See PDF</a></span>
                  {m !== null && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${tone(m)}`}>{m}% match</span>}
                </label>
              ))}
              <label className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 ${choice === "file" ? "border-violet-600 bg-violet-50" : "border-slate-200 hover:border-slate-300"}`}>
                <input type="radio" name="cv" className="mt-1" checked={choice === "file"} onChange={() => setChoice("file")} />
                <span className="flex-1"><b className="block text-sm text-slate-900"><FileUp size={14} className="mr-1 inline" />Upload my own CV (PDF)</b>
                  {choice === "file" && <input type="file" accept="application/pdf,.pdf" className="mt-2 block text-sm" onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f && (f.size > 4 * 1024 * 1024 || !/\.pdf$/i.test(f.name))) { setError("Choose a PDF under 4 MB."); setFile(null); return; } setError(""); setFile(f); }} />}
                  {choice === "file" && previous?.file && !file && <span className="mt-1 block text-xs text-slate-500">You already sent “{previous.cvName}”. Choose a new file only to replace it.</span>}</span>
              </label>
            </div>

            <div className="mt-3 rounded-xl border border-dashed border-violet-300 bg-violet-50/50 p-3">
              <p className="text-sm font-semibold text-violet-950">{madeHere ? "Want to improve your CV for this job?" : resumes.length ? "No CV fits this job well? Make one for this job description." : "No CV yet? Make one for this job description."}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => setMaking("ai")} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white"><Sparkles size={14} /> Tailor my CV to this job with AI</button>
                {!madeHere && <button type="button" disabled={busy} onClick={() => void scratch()} className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 py-2 text-xs font-semibold text-violet-800"><PenLine size={14} /> Start a CV from scratch</button>}
                {madeHere && <a href={`/jobs/resumes/${madeHere.id}${tail}`} className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 py-2 text-xs font-semibold text-violet-800"><FileText size={14} /> Edit my CV for this job</a>}
              </div>
              <p className="mt-2 text-xs text-violet-900/80">CVs made here also appear in Job Search → My resumes, marked “Made in Opportunity Hub”.</p>
            </div>

            <h3 className="mt-5 text-sm font-bold text-slate-900">2 · Your details</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-600">Mobile number *<input className={input} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" maxLength={18} placeholder="98xxxxxx10" /></label>
              <label className="block text-xs font-semibold text-slate-600">Email<input className={`${input} bg-slate-50`} value={studentEmail} readOnly /></label>
              <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">Note for the placement team (optional)<textarea className={`${input} font-normal`} rows={2} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: available from June, can relocate" /></label>
            </div>
            {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy} onClick={() => void submit()} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-60">{busy ? <><Loader2 size={16} className="animate-spin" /> Sending…</> : <><Send size={16} /> {previous ? "Update my application" : "Send my application"}</>}</button>
              <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
              <p className="w-full text-xs text-slate-500">Your application goes to your placement team, who send it to {job.company}.</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- my applications ----------
function MyApplications({ jobs, applications, resumes, onApply }: { jobs: CampusJob[]; applications: MyApplication[]; resumes: MyResume[]; onApply: (j: CampusJob) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const jobOf = new Map(jobs.map((j) => [j.id, j]));
  const list = [...applications].sort((a, b) => b.at.localeCompare(a.at));
  async function withdraw(jobId: string) {
    setBusy(jobId); setError("");
    const { error: failed } = await createClient().rpc("campus_withdraw", { p_job: jobId });
    setBusy(null);
    if (failed) setError(failed.message.replace(/^.*?:\s*/, "")); else router.refresh();
  }
  if (!list.length) return <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">You have not applied yet. Open jobs are in the first tab.</p>;
  const stepOf = (s: string) => (s === "shortlisted" ? 3 : s === "forwarded" || s === "not_selected" ? 2 : 1);
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {list.map((a) => {
        const j = jobOf.get(a.jobId); if (!j) return null;
        const cv = a.file ? `Own PDF: ${a.cvName}` : resumes.find((r) => r.id === a.resumeId)?.role ?? a.cvName ?? "";
        return (
          <article key={a.id} className={`rounded-2xl border bg-white p-4 shadow-soft md:p-5 ${a.status === "withdrawn" ? "border-slate-200 opacity-70" : "border-slate-200"}`}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1"><h2 className="font-bold text-slate-900">{j.position}</h2><p className="text-sm text-slate-600">{j.company} · applied {dayText(a.at)}</p><p className="mt-1 text-xs text-slate-500">CV sent: {cv || "—"}</p></div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${a.status === "shortlisted" ? "bg-emerald-100 text-emerald-800" : a.status === "not_selected" || a.status === "withdrawn" ? "bg-slate-100 text-slate-600" : a.status === "forwarded" ? "bg-sky-100 text-sky-800" : "bg-violet-100 text-violet-800"}`}>{STATUS_NAMES[a.status]}</span>
            </div>
            {a.status !== "withdrawn" && (
              <ol className="mt-4 flex items-center gap-2 text-[11px] font-semibold" aria-label="Progress">
                {["Applied", "Sent to employer", "Shortlisted"].map((s, i) => <li key={s} className="flex flex-1 items-center gap-2"><span className={`h-2 flex-1 rounded-full ${stepOf(a.status) > i ? "bg-violet-500" : "bg-slate-200"}`} /><span className={stepOf(a.status) > i ? "text-violet-800" : "text-slate-400"}>{s}</span></li>)}
              </ol>
            )}
            {a.status === "applied" && isOpen(j) && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => onApply(j)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Change CV or number</button>
                <button type="button" disabled={busy === j.id} onClick={() => void withdraw(j.id)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50">Withdraw</button>
              </div>
            )}
            {a.status === "withdrawn" && isOpen(j) && <button type="button" onClick={() => onApply(j)} className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700">Apply again</button>}
          </article>
        );
      })}
    </div>
  );
}

// ---------- my insights ----------
function Insights({ jobs, applications, resumes }: { jobs: CampusJob[]; applications: MyApplication[]; resumes: MyResume[] }) {
  const live = applications.filter((a) => a.status !== "withdrawn");
  const jobOf = new Map(jobs.map((j) => [j.id, j]));
  const applied = new Set(live.map((a) => a.jobId));
  const openNot = jobs.filter((j) => isOpen(j) && !applied.has(j.id));
  const urgent = openNot.filter((j) => j.apply_by && new Date(`${j.apply_by}T23:59:59+05:30`).getTime() - Date.now() < 3 * 86400000);
  const matches = live.map((a) => { const j = jobOf.get(a.jobId); const r = resumes.find((x) => x.id === a.resumeId); return j && r ? matchOf(j.skills, textOf(r.content)) : null; }).filter((m): m is number => m !== null);
  const avg = matches.length ? Math.round(matches.reduce((n, m) => n + m, 0) / matches.length) : null;
  const tiles: Array<[string, string, string]> = [
    ["Applied", String(live.length), `of ${jobs.filter((j) => j.status !== "draft").length} jobs shared`],
    ["Sent to employers", String(live.filter((a) => a.status !== "applied").length), "by your placement team"],
    ["Shortlisted", String(live.filter((a) => a.status === "shortlisted").length), "so far"],
    ["Open, not applied", String(openNot.length), urgent.length ? `${urgent.length} closing in 3 days` : "jobs you can still apply to"],
    ["CV match", avg === null ? "—" : `${avg}%`, "average skills match of the CVs you sent"],
  ];
  const byField = Object.entries(CAMPUS_FIELDS).map(([k, v]) => ({ v, shared: jobs.filter((j) => j.status !== "draft" && j.field === k).length, mine: live.filter((a) => jobOf.get(a.jobId)?.field === k).length })).filter((x) => x.shared > 0);
  const maxF = Math.max(1, ...byField.map((x) => x.shared));
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (5 - i)); const key = d.toISOString().slice(0, 7); return { label: d.toLocaleDateString("en-IN", { month: "short" }), n: live.filter((a) => a.at.slice(0, 7) === key).length }; });
  const maxM = Math.max(1, ...months.map((m) => m.n));
  const platform = live.filter((a) => a.resumeId).length; const own = live.filter((a) => a.file).length;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">{tiles.map(([t, v, s]) => <div key={t} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft"><div className="text-xs font-semibold text-slate-500">{t}</div><div className="mt-1 text-2xl font-extrabold text-slate-900">{v}</div><div className="mt-0.5 text-xs text-slate-500">{s}</div></div>)}</div>
      {urgent.length > 0 && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-900"><b>Closing soon:</b> {urgent.map((j) => `${j.position} at ${j.company}`).join(", ")}. Apply before the last date.</p>}
      {avg !== null && avg < 50 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">Your CVs show fewer than half of the skills these jobs ask for. Use “Tailor my CV to this job with AI” when you apply: employers and their software look for those words.</p>}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
          <h3 className="text-base font-bold text-slate-900">Jobs by field: shared and applied</h3>
          {byField.length === 0 ? <p className="mt-2 text-sm text-slate-500">No jobs yet.</p> : <ul className="mt-3 space-y-3">{byField.map((x) => (
            <li key={x.v} className="text-sm"><div className="flex justify-between"><b className="text-slate-800">{x.v}</b><span className="text-xs text-slate-500">applied {x.mine} of {x.shared}</span></div>
              <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="relative h-2 rounded-full bg-violet-200" style={{ width: `${(x.shared / maxF) * 100}%` }}><div className="h-2 rounded-full bg-violet-600" style={{ width: `${x.shared ? (x.mine / x.shared) * 100 : 0}%` }} /></div></div></li>
          ))}</ul>}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
          <h3 className="text-base font-bold text-slate-900">My applications, last 6 months</h3>
          <div className="mt-4 flex h-32 items-end gap-3">{months.map((m) => <div key={m.label} className="flex flex-1 flex-col items-center gap-1"><span className="text-[10px] font-semibold text-slate-600">{m.n || ""}</span><div className="w-full rounded-t bg-violet-500" style={{ height: `${(m.n / maxM) * 100}%`, minHeight: m.n ? 4 : 0 }} /><span className="text-[10px] text-slate-500">{m.label}</span></div>)}</div>
          <p className="mt-3 text-xs text-slate-500">CVs sent: {platform} made on the platform · {own} own PDF</p>
        </section>
      </div>
    </div>
  );
}
