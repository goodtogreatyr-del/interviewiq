"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, CheckCircle2, ClipboardPaste, Download, FileUp, Inbox, Loader2, Mail, Megaphone, PenLine, Send, Sparkles, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CAMPUS_FIELDS, HUB_NAME, STATUS_NAMES, dayText, isOpen, type CampusJob, type Extracted } from "@/lib/campus/shared";

export type Application = { id: string; jobId: string; studentId: string; phone: string; note: string; status: string; at: string; cv: "file" | "platform" | "none"; cvName: string };
export type Forward = { id: string; jobId: string; to: string; subject: string; count: number; status: string; error: string; at: string };
export type Person = { id: string; name: string; email: string; section: string; domain: string; joined: boolean };
type Tab = "post" | "sent" | "inbox" | "analytics";

const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100";
const label = "block text-xs font-semibold text-slate-600";
const small = "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50";
const EMPTY: Extracted = { company: "", location: "", position: "", salary: "", skills: [], description: "", field: "other", employer_email: "", apply_by: "" };

export default function BoardClient(props: {
  collegeId: string; collegeName: string; jobs: CampusJob[]; applications: Application[]; forwards: Forward[]; people: Person[];
  gmail: string | null; gmailReady: boolean; gmailResult: string | null; startTab: string | null; startJob: string | null;
}) {
  const { jobs, applications } = props;
  const [tab, setTab] = useState<Tab>((["post", "sent", "inbox", "analytics"].includes(props.startTab ?? "") ? props.startTab : "post") as Tab);
  const [inboxJob, setInboxJob] = useState(props.startJob ?? "");
  const live = applications.filter((a) => a.status !== "withdrawn");
  const fresh = live.filter((a) => a.status === "applied").length;
  const tabs: Array<[Tab, string, React.ReactNode]> = [
    ["post", "Post a job", <Megaphone key="p" size={16} />],
    ["sent", `Sent items (${jobs.filter((j) => j.status !== "draft").length})`, <Send key="s" size={16} />],
    ["inbox", `Inbox (${live.length})${fresh ? ` · ${fresh} new` : ""}`, <Inbox key="i" size={16} />],
    ["analytics", "Analytics", <BarChart3 key="a" size={16} />],
  ];
  return (
    <>
      <div role="tablist" aria-label="Campus Job Board" className="mt-6 flex flex-wrap gap-2">
        {tabs.map(([id, text, icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold ${tab === id ? "bg-violet-600 text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-violet-700 hover:ring-violet-300"}`}>{icon}{text}</button>
        ))}
      </div>
      <div className="mt-5">
        {tab === "post" && <PostJob collegeId={props.collegeId} students={props.people.length} onDone={() => setTab("sent")} />}
        {tab === "sent" && <SentItems jobs={jobs} applications={applications} forwards={props.forwards} openInbox={(id) => { setInboxJob(id); setTab("inbox"); }} />}
        {tab === "inbox" && <InboxView {...props} job={inboxJob} setJob={setInboxJob} />}
        {tab === "analytics" && <Analytics jobs={jobs} applications={applications} people={props.people} forwards={props.forwards} />}
      </div>
    </>
  );
}

// ---------- 1. post a job: paste or upload, read the fields, check them, push ----------
function PostJob({ collegeId, students, onDone }: { collegeId: string; students: number; onDone: () => void }) {
  const router = useRouter();
  const [way, setWay] = useState<"paste" | "file" | "type">("paste");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState<Extracted | null>(null);
  const [skillText, setSkillText] = useState("");
  const [busy, setBusy] = useState<"read" | "push" | "draft" | null>(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState("");

  async function read() {
    setError(""); setDone("");
    if (way === "paste" && text.trim().length < 40) { setError("Paste the full job post first."); return; }
    if (way === "file" && !file) { setError("Choose the file first."); return; }
    setBusy("read");
    const body = new FormData();
    if (way === "file" && file) body.set("file", file); else body.set("text", text);
    try {
      const res = await fetch("/api/campus/extract", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "It did not work. Please try again.");
      else { setForm(data as Extracted); setSkillText((data as Extracted).skills.join(", ")); }
    } catch { setError("The connection was lost. Please try again."); }
    setBusy(null);
  }
  const set = (k: keyof Extracted, v: string) => form && setForm({ ...form, [k]: v });
  const skills = skillText.split(/[,\n]/).map((s) => s.trim()).filter(Boolean).filter((s, i, a) => a.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === i).slice(0, 15);
  const problem = !form ? "" : form.company.trim().length < 1 ? "Write the company name." : form.position.trim().length < 2 ? "Write the position." : form.description.trim().length < 30 ? "Add the job description (at least a few lines)." : form.employer_email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.employer_email.trim()) ? "The employer's email does not look right." : "";

  async function save(status: "published" | "draft") {
    if (!form || problem) { setError(problem); return; }
    setBusy(status === "published" ? "push" : "draft"); setError("");
    const db = createClient();
    const { data: made, error: failed } = await db.from("campus_jobs").insert({
      college_id: collegeId, status, company: form.company.trim(), position: form.position.trim(), location: form.location.trim(), salary: form.salary.trim(),
      skills, description: form.description.trim(), field: form.field, apply_by: form.apply_by || null,
    }).select("id").single();
    if (!failed && made && form.employer_email.trim()) await db.from("campus_job_contacts").insert({ job_id: made.id, college_id: collegeId, employer_email: form.employer_email.trim() });
    setBusy(null); setConfirm(false);
    if (failed) { setError("The job could not be saved. Check the details and try again."); return; }
    setDone(status === "published" ? `Pushed. Every student now sees “${form.position}” at ${form.company} in ${HUB_NAME}.` : "Saved as a draft. Push it from Sent items when you are ready.");
    setForm(null); setText(""); setFile(null); setSkillText("");
    router.refresh();
    if (status === "draft") onDone();
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-6">
      {done && <p role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={18} className="mt-0.5 shrink-0" />{done}</p>}
      {!form ? (
        <>
          <h2 className="text-lg font-bold text-slate-900">1 · Add the job post</h2>
          <p className="mt-1 text-sm text-slate-600">Paste the job post (email, WhatsApp message, website text) or upload the file. AI picks out the company, location, position, salary, skills and description. You check them before anything goes to students.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {([["paste", "Paste the text", <ClipboardPaste key="a" size={16} />], ["file", "Upload a file", <FileUp key="b" size={16} />], ["type", "Type it myself", <PenLine key="c" size={16} />]] as const).map(([id, t, icon]) => (
              <button key={id} type="button" aria-pressed={way === id} onClick={() => { setWay(id); setError(""); if (id === "type") { setForm({ ...EMPTY }); setSkillText(""); } }}
                className={`inline-flex items-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-semibold ${way === id ? "border-violet-600 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-700 hover:border-slate-300"}`}>{icon}{t}</button>
            ))}
          </div>
          {way === "paste" && <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} placeholder="Paste the whole job post here…" className={`${input} mt-4 font-normal`} aria-label="Job post text" />}
          {way === "file" && (
            <label className="mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600 hover:border-violet-400">
              <FileUp size={26} className="text-violet-600" />
              <span><b>{file ? file.name : "Choose the job post file"}</b><br />PDF, Word (.docx), picture (PNG/JPG) or .txt · up to 4 MB</span>
              <input type="file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt" className="sr-only" onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f && f.size > 4 * 1024 * 1024) { setError("The file is larger than 4 MB."); return; } setFile(f); setError(""); }} />
            </label>
          )}
          {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          <button type="button" disabled={busy !== null} onClick={() => void read()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-60">
            {busy === "read" ? <><Loader2 size={16} className="animate-spin" /> Reading the job post…</> : <><Sparkles size={16} /> Read the job details</>}
          </button>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h2 className="text-lg font-bold text-slate-900">2 · Check the details</h2><p className="mt-1 text-sm text-slate-600">Correct anything that is wrong. Students see exactly this.</p></div>
            <button type="button" onClick={() => { setForm(null); setError(""); }} className={small}><X size={14} /> Start again</button>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className={label}>Company name *<input className={input} value={form.company} maxLength={120} onChange={(e) => set("company", e.target.value)} /></label>
            <label className={label}>Position *<input className={input} value={form.position} maxLength={120} onChange={(e) => set("position", e.target.value)} /></label>
            <label className={label}>Location<input className={input} value={form.location} maxLength={120} placeholder="For example: Gurugram, or Pan India" onChange={(e) => set("location", e.target.value)} /></label>
            <label className={label}>Salary<input className={input} value={form.salary} maxLength={80} placeholder="For example: ₹6-8 LPA" onChange={(e) => set("salary", e.target.value)} /></label>
            <label className={`${label} md:col-span-2`}>Skills required (separate with commas)<input className={input} value={skillText} onChange={(e) => setSkillText(e.target.value)} placeholder="Excel, Communication, B2B sales" />
              {skills.length > 0 && <span className="mt-2 flex flex-wrap gap-1.5">{skills.map((s) => <span key={s} className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800">{s}</span>)}</span>}</label>
            <label className={label}>Field<select className={input} value={form.field} onChange={(e) => set("field", e.target.value)}>{Object.entries(CAMPUS_FIELDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className={label}>Last date to apply (optional)<input type="date" className={input} value={form.apply_by} onChange={(e) => set("apply_by", e.target.value)} /></label>
            <label className={`${label} md:col-span-2`}>Employer HR email (optional, only your team sees it; used to send the applications)<input className={input} value={form.employer_email} maxLength={200} placeholder="hr@company.com" onChange={(e) => set("employer_email", e.target.value)} /></label>
            <label className={`${label} md:col-span-2`}>Job description *<textarea className={`${input} font-normal`} rows={12} value={form.description} maxLength={12000} onChange={(e) => set("description", e.target.value)} /></label>
          </div>
          {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          {!confirm ? (
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => { if (problem) setError(problem); else { setError(""); setConfirm(true); } }} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-700"><Megaphone size={16} /> Push to students</button>
              <button type="button" disabled={busy !== null} onClick={() => void save("draft")} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">{busy === "draft" ? "Saving…" : "Save as draft"}</button>
            </div>
          ) : (
            <div role="alertdialog" aria-labelledby="push-q" className="mt-5 rounded-2xl border-2 border-violet-300 bg-violet-50 p-4">
              <p id="push-q" className="text-sm font-bold text-violet-950">Push “{form.position}” at {form.company} to all {students} students?</p>
              <p className="mt-1 text-sm text-violet-900">They will see it in {HUB_NAME} straight away and can apply. You can close applications later from Sent items.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={busy !== null} onClick={() => void save("published")} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-60">{busy === "push" ? <><Loader2 size={16} className="animate-spin" /> Pushing…</> : "Yes, push it"}</button>
                <button type="button" onClick={() => setConfirm(false)} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-violet-900 hover:bg-violet-100">Not yet</button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ---------- 2. sent items: jobs pushed, drafts, emails to employers ----------
function SentItems({ jobs, applications, forwards, openInbox }: { jobs: CampusJob[]; applications: Application[]; forwards: Forward[]; openInbox: (id: string) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const count = (id: string) => applications.filter((a) => a.jobId === id && a.status !== "withdrawn").length;
  async function change(id: string, patch: Record<string, unknown>) {
    setBusy(id); setError("");
    const { error: failed } = await createClient().from("campus_jobs").update(patch).eq("id", id);
    setBusy(null);
    if (failed) setError("That did not work. Try again."); else router.refresh();
  }
  async function remove(id: string) {
    setBusy(id); setError("");
    const { error: failed } = await createClient().from("campus_jobs").delete().eq("id", id);
    setBusy(null); setRemoving(null);
    if (failed) setError("The draft could not be deleted."); else router.refresh();
  }
  const pushed = jobs.filter((j) => j.status !== "draft");
  const drafts = jobs.filter((j) => j.status === "draft");
  const jobName = (id: string) => { const j = jobs.find((x) => x.id === id); return j ? `${j.position} · ${j.company}` : "Job"; };
  return (
    <div className="space-y-5">
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
        <h2 className="text-base font-bold text-slate-900">Jobs pushed to students</h2>
        {pushed.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nothing pushed yet. Post a job first.</p> : (
          <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-2 pr-3">Position</th><th className="pr-3">Company</th><th className="pr-3">Pushed on</th><th className="pr-3">Last date</th><th className="pr-3">Applications</th><th className="pr-3">Status</th><th></th></tr></thead>
            <tbody className="divide-y divide-slate-100">{pushed.map((j) => {
              const open = isOpen(j);
              return (
                <tr key={j.id}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{j.position}<span className="block text-xs font-normal text-slate-500">{CAMPUS_FIELDS[j.field]}{j.location && ` · ${j.location}`}</span></td>
                  <td className="pr-3">{j.company}</td><td className="pr-3">{dayText(j.published_at)}</td><td className="pr-3">{j.apply_by ? dayText(j.apply_by) : "—"}</td>
                  <td className="pr-3"><button type="button" onClick={() => openInbox(j.id)} className="font-bold text-violet-700 underline">{count(j.id)}</button></td>
                  <td className="pr-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${open ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{open ? "Open" : j.status === "closed" ? "Closed" : "Last date passed"}</span></td>
                  <td className="whitespace-nowrap py-2 text-right">{j.status === "published"
                    ? <button type="button" disabled={busy === j.id} onClick={() => void change(j.id, { status: "closed" })} className={small}>Close applications</button>
                    : <button type="button" disabled={busy === j.id} onClick={() => void change(j.id, { status: "published", apply_by: null })} className={small}>Reopen</button>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>

      {drafts.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
          <h2 className="text-base font-bold text-slate-900">Drafts (students do not see these)</h2>
          <ul className="mt-3 divide-y divide-slate-100">{drafts.map((j) => (
            <li key={j.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              <span className="mr-auto"><b className="text-slate-900">{j.position}</b> <span className="text-slate-500">at {j.company} · saved {dayText(j.created_at)}</span></span>
              {removing === j.id ? <>
                <span className="text-xs text-red-700">Delete this draft?</span>
                <button type="button" onClick={() => void remove(j.id)} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">Yes, delete</button>
                <button type="button" onClick={() => setRemoving(null)} className={small}>Keep</button>
              </> : <>
                <button type="button" disabled={busy === j.id} onClick={() => void change(j.id, { status: "published" })} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white"><Megaphone size={14} /> Push to students</button>
                <button type="button" aria-label={`Delete draft ${j.position}`} onClick={() => setRemoving(j.id)} className={`${small} text-red-700`}><Trash2 size={14} /></button>
              </>}
            </li>
          ))}</ul>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
        <h2 className="text-base font-bold text-slate-900">Applications emailed to employers</h2>
        {forwards.length === 0 ? <p className="mt-2 text-sm text-slate-500">None yet. Send applications from the Inbox.</p> : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">{forwards.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <span className="mr-auto"><b className="text-slate-900">{jobName(f.jobId)}</b> <span className="text-slate-500">→ {f.to} · {f.count} {f.count === 1 ? "student" : "students"}</span></span>
              <span className="text-xs text-slate-500">{new Date(f.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${f.status === "sent" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"}`} title={f.error}>{f.status === "sent" ? "Sent" : "Failed"}</span>
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}

// ---------- 3. inbox: applications received, email them to the employer ----------
function InboxView(props: { jobs: CampusJob[]; applications: Application[]; people: Person[]; collegeName: string; gmail: string | null; gmailReady: boolean; gmailResult: string | null; job: string; setJob: (id: string) => void }) {
  const { jobs, applications, people, job, setJob } = props;
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [mailing, setMailing] = useState(false);
  const [error, setError] = useState("");
  const who = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const jobOf = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs]);
  const rows = applications.filter((a) => (!job || a.jobId === job) && (status ? a.status === status : a.status !== "withdrawn"));
  const chosen = rows.filter((a) => picked.has(a.id));
  const oneJob = chosen.length > 0 && chosen.every((a) => a.jobId === chosen[0].jobId) ? jobOf.get(chosen[0].jobId) ?? null : null;
  async function setState(id: string, s: string) {
    setError("");
    const { error: failed } = await createClient().from("campus_applications").update({ status: s, updated_at: new Date().toISOString() }).eq("id", id);
    if (failed) setError("The status could not be changed."); else router.refresh();
  }
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const gmailNote: Record<string, string> = { connected: "Gmail is connected. You can now send applications.", cancelled: "Gmail was not connected.", failed: "Gmail could not be connected. Try again.", nosend: "Allow “Send email on your behalf” when Google asks.", off: "Sending from Gmail is not switched on yet." };
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
      {props.gmailResult && gmailNote[props.gmailResult] && <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2.5 text-sm text-violet-900">{gmailNote[props.gmailResult]}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>Job<select className={`${input} min-w-[260px]`} value={job} onChange={(e) => { setJob(e.target.value); setPicked(new Set()); }}><option value="">All jobs</option>{jobs.filter((j) => j.status !== "draft").map((j) => <option key={j.id} value={j.id}>{j.position} · {j.company}</option>)}</select></label>
        <label className={label}>Status<select className={input} value={status} onChange={(e) => { setStatus(e.target.value); setPicked(new Set()); }}><option value="">All (not withdrawn)</option>{Object.entries(STATUS_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <a href={`/api/campus/export${job ? `?job=${job}` : ""}`} className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={16} /> Excel</a>
        <button type="button" disabled={!chosen.length} onClick={() => { if (!oneJob) setError("Choose students of one job: an email goes to one employer."); else { setError(""); setMailing(true); } }} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50"><Mail size={16} /> Email to employer ({chosen.length})</button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {rows.length === 0 ? <p className="mt-6 text-sm text-slate-500">No applications here yet.</p> : (
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-slate-500"><tr>
            <th className="py-2 pr-2"><input type="checkbox" aria-label="Select all" checked={rows.length > 0 && rows.every((a) => picked.has(a.id))} onChange={(e) => setPicked(e.target.checked ? new Set(rows.slice(0, 30).map((a) => a.id)) : new Set())} /></th>
            <th className="pr-3">Name</th><th className="pr-3">Phone</th><th className="pr-3">Email</th><th className="pr-3">Company</th><th className="pr-3">Position</th><th className="pr-3">Date</th><th className="pr-3">CV</th><th>Status</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.map((a) => {
            const p = who.get(a.studentId); const j = jobOf.get(a.jobId);
            return (
              <tr key={a.id} className={picked.has(a.id) ? "bg-violet-50/60" : ""}>
                <td className="py-2.5 pr-2"><input type="checkbox" aria-label={`Select ${p?.name ?? "student"}`} checked={picked.has(a.id)} onChange={() => toggle(a.id)} /></td>
                <td className="pr-3 font-semibold text-slate-900">{p?.name ?? "Student"}{p?.section && <span className="block text-xs font-normal text-slate-500">Section {p.section}{p.domain && ` · ${p.domain}`}</span>}{a.note && <span className="mt-0.5 block max-w-[220px] text-xs font-normal italic text-slate-500" title={a.note}>“{a.note.slice(0, 80)}{a.note.length > 80 ? "…" : ""}”</span>}</td>
                <td className="pr-3">{a.phone ? <a href={`tel:${a.phone}`} className="text-slate-700">{a.phone}</a> : "—"}</td>
                <td className="pr-3">{p?.email ? <a href={`mailto:${p.email}`} className="text-violet-700">{p.email}</a> : "—"}</td>
                <td className="pr-3">{j?.company ?? ""}</td><td className="pr-3">{j?.position ?? ""}</td>
                <td className="pr-3 whitespace-nowrap">{dayText(a.at)}</td>
                <td className="pr-3">{a.cv === "none" ? <span className="text-xs text-slate-400">None</span> : <a href={`/api/campus/cv/${a.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700"><Download size={13} /> {a.cv === "file" ? "Own PDF" : "Platform CV"}</a>}</td>
                <td>{a.status === "withdrawn" ? <span className="text-xs text-slate-500">Withdrawn</span> : <select aria-label="Status" value={a.status} onChange={(e) => void setState(a.id, e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">{["applied", "forwarded", "shortlisted", "not_selected"].map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}</select>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
      {mailing && oneJob && <EmailEmployer job={oneJob} apps={chosen} who={who} collegeName={props.collegeName} gmail={props.gmail} gmailReady={props.gmailReady} onClose={() => setMailing(false)} onSent={() => { setMailing(false); setPicked(new Set()); router.refresh(); }} />}
    </section>
  );
}

function EmailEmployer({ job, apps, who, collegeName, gmail, gmailReady, onClose, onSent }: { job: CampusJob; apps: Application[]; who: Map<string, Person>; collegeName: string; gmail: string | null; gmailReady: boolean; onClose: () => void; onSent: () => void }) {
  const list = apps.map((a, i) => { const p = who.get(a.studentId); return `${i + 1}. ${p?.name ?? "Student"}${p?.domain ? ` (${p.domain})` : ""} · ${a.phone} · ${p?.email ?? ""}`; }).join("\n");
  const [to, setTo] = useState(job.employer_email);
  const [subject, setSubject] = useState(`Applications from ${collegeName} for ${job.position}`.slice(0, 200));
  const [body, setBody] = useState(`Dear Hiring Team,\n\nGreetings from the Placement Cell, ${collegeName}.\n\nWith reference to the ${job.position} opening at ${job.company}, please find attached the CVs of ${apps.length} interested ${apps.length === 1 ? "student" : "students"}, along with an Excel sheet of their contact details.\n\n${list}\n\nWe would be glad to arrange interviews on campus or online at your convenience. Please let us know the next steps.\n\nWarm regards,\nPlacement Cell\n${collegeName}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) (done ? onSent : onClose)(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy, done, onClose, onSent]);
  async function go() {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/campus/forward", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId: job.id, to: to.trim(), subject, body, applicationIds: apps.map((a) => a.id) }) });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "The email was not sent."); else setDone(`Sent from ${data.from} to ${to.trim()} with ${data.sent} ${data.sent === 1 ? "CV" : "CVs"}.${data.missing?.length ? ` No CV was found for ${data.missing.join(", ")}.` : ""}`);
    } catch { setError("The connection was lost. Check Sent items before trying again."); }
    setBusy(false);
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="mail-title">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><h2 id="mail-title" className="text-lg font-bold text-slate-900">Email {apps.length} {apps.length === 1 ? "application" : "applications"} to {job.company}</h2><button type="button" autoFocus aria-label="Close" onClick={done ? onSent : onClose} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X size={20} /></button></div>
        {done ? (
          <div className="mt-4"><p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={18} className="mt-0.5 shrink-0" />{done}</p><button type="button" onClick={onSent} className="mt-4 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white">Done</button></div>
        ) : !gmailReady ? (
          <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">Sending from Gmail is not switched on yet: the Google settings are missing on the server. Until then, use <b>Excel</b> and the CV links to send it yourself.</p>
        ) : !gmail ? (
          <div className="mt-4 rounded-xl bg-violet-50 p-4 text-sm text-violet-950"><p>Connect your Gmail once. The email then goes from your own address, with the CVs attached. The app can only send mail; it cannot read your inbox.</p>
            <a href={`/api/gmail/connect?back=${encodeURIComponent(`/board?tab=inbox&job=${job.id}`)}`} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white"><Mail size={16} /> Connect Gmail</a></div>
        ) : (
          <>
            <p className="mt-1 text-sm text-slate-600">From <b>{gmail}</b>. Each student’s CV and an Excel sheet of their details are attached.</p>
            <label className={`${label} mt-4`}>Employer email (To)<input className={input} value={to} onChange={(e) => setTo(e.target.value)} placeholder="hr@company.com" /></label>
            <label className={`${label} mt-3`}>Subject<input className={input} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} /></label>
            <label className={`${label} mt-3`}>Message<textarea className={`${input} font-normal`} rows={12} value={body} maxLength={8000} onChange={(e) => setBody(e.target.value)} /></label>
            {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={busy || !to.trim()} onClick={() => void go()} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-60">{busy ? <><Loader2 size={16} className="animate-spin" /> Sending…</> : <><Send size={16} /> Send email</>}</button>
              <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- 4. analytics ----------
function Bar({ value, max, tone = "bg-violet-500" }: { value: number; max: number; tone?: string }) {
  return <div className="h-2 w-full min-w-[80px] rounded-full bg-slate-100"><div className={`h-2 rounded-full ${tone}`} style={{ width: `${max ? Math.max(3, Math.round((value / max) * 100)) : 0}%` }} /></div>;
}
function Table({ title, head, rows, note }: { title: string; head: string[]; rows: Array<Array<React.ReactNode>>; note?: string }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
      <h3 className="text-base font-bold text-slate-900">{title}</h3>{note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
      {rows.length === 0 ? <p className="mt-2 text-sm text-slate-500">No data yet.</p> : (
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-slate-500"><tr>{head.map((h) => <th key={h} className="py-2 pr-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k} className="py-2 pr-3">{c}</td>)}</tr>)}</tbody>
        </table></div>
      )}
    </section>
  );
}
function Analytics({ jobs, applications, people, forwards }: { jobs: CampusJob[]; applications: Application[]; people: Person[]; forwards: Forward[] }) {
  const shared = jobs.filter((j) => j.status !== "draft");
  const apps = applications.filter((a) => a.status !== "withdrawn");
  const who = new Map(people.map((p) => [p.id, p]));
  const applicants = new Set(apps.map((a) => a.studentId));
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const tiles: Array<[string, string, string]> = [
    ["Jobs shared", String(shared.length), `${shared.filter((j) => isOpen(j)).length} open now`],
    ["Applications", String(apps.length), `${apps.filter((a) => a.status === "applied").length} not sent yet`],
    ["Students who applied", `${applicants.size}`, `${pct(applicants.size, people.length)} of ${people.length} students`],
    ["Per job", shared.length ? (apps.length / shared.length).toFixed(1) : "0", "applications on average"],
    ["Sent to employers", String(apps.filter((a) => ["forwarded", "shortlisted", "not_selected"].includes(a.status)).length), `${forwards.filter((f) => f.status === "sent").length} emails`],
    ["Shortlisted", String(apps.filter((a) => a.status === "shortlisted").length), "marked by your team"],
  ];
  const byJob = shared.map((j) => { const list = apps.filter((a) => a.jobId === j.id); return { j, n: list.length, sent: list.filter((a) => a.status !== "applied").length, short: list.filter((a) => a.status === "shortlisted").length }; }).sort((a, b) => b.n - a.n);
  const maxJob = Math.max(1, ...byJob.map((x) => x.n));
  const group = (key: (p: Person) => string, blank: string) => {
    const m = new Map<string, { students: number; applied: Set<string>; apps: number }>();
    for (const p of people) { const k = key(p) || blank; const v = m.get(k) ?? { students: 0, applied: new Set(), apps: 0 }; v.students += 1; m.set(k, v); }
    for (const a of apps) { const p = who.get(a.studentId); if (!p) continue; const k = key(p) || blank; const v = m.get(k) ?? { students: 0, applied: new Set(), apps: 0 }; v.applied.add(a.studentId); v.apps += 1; m.set(k, v); }
    return [...m.entries()].map(([k, v]) => ({ k, students: v.students, applied: v.applied.size, apps: v.apps })).sort((a, b) => b.apps - a.apps || a.k.localeCompare(b.k));
  };
  const bySection = group((p) => (p.section ? `Section ${p.section}` : ""), "No section");
  const byDomain = group((p) => p.domain, "Not set");
  const byField = Object.entries(CAMPUS_FIELDS).map(([k, v]) => { const js = shared.filter((j) => j.field === k); const n = apps.filter((a) => js.some((j) => j.id === a.jobId)).length; return { v, jobs: js.length, n }; }).filter((x) => x.jobs > 0);
  const maxField = Math.max(1, ...byField.map((x) => x.n));
  // last 8 weeks, applications per week
  const weeks = Array.from({ length: 8 }, (_, i) => { const end = Date.now() - i * 7 * 86400000; const start = end - 7 * 86400000; return { label: new Date(start).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }), n: apps.filter((a) => { const t = new Date(a.at).getTime(); return t > start && t <= end; }).length, jobs: shared.filter((j) => { const t = new Date(j.published_at ?? j.created_at).getTime(); return t > start && t <= end; }).length }; }).reverse();
  const maxWeek = Math.max(1, ...weeks.map((w) => Math.max(w.n, w.jobs)));
  const neverApplied = people.filter((p) => p.joined && !applicants.has(p.id)).length;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">{tiles.map(([t, v, s]) => <div key={t} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft"><div className="text-xs font-semibold text-slate-500">{t}</div><div className="mt-1 text-2xl font-extrabold text-slate-900">{v}</div><div className="mt-0.5 text-xs text-slate-500">{s}</div></div>)}</div>
      {neverApplied > 0 && shared.length > 0 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950"><b>{neverApplied}</b> signed-up {neverApplied === 1 ? "student has" : "students have"} not applied to any campus job yet. The section table below shows where they are.</p>}
      <Table title="Job-wise" note="Applications per job, and how far they have gone" head={["Job", "Field", "Pushed on", "Applications", "", "% of students", "Sent", "Shortlisted"]}
        rows={byJob.map(({ j, n, sent, short }) => [<span key="a" className="font-semibold text-slate-900">{j.position}<span className="block text-xs font-normal text-slate-500">{j.company}</span></span>, CAMPUS_FIELDS[j.field], dayText(j.published_at), <b key="b">{n}</b>, <Bar key="c" value={n} max={maxJob} />, pct(new Set(apps.filter((a) => a.jobId === j.id).map((a) => a.studentId)).size, people.length), sent, short])} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Table title="Section-wise" note="How many students of each section applied" head={["Section", "Students", "Applied", "%", "Applications"]} rows={bySection.map((x) => [<b key="a">{x.k}</b>, x.students, x.applied, pct(x.applied, x.students), x.apps])} />
        <Table title="Domain-wise (student specialisation)" head={["Domain", "Students", "Applied", "%", "Applications"]} rows={byDomain.map((x) => [<b key="a">{x.k}</b>, x.students, x.applied, pct(x.applied, x.students), x.apps])} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Table title="Jobs shared and applied, by field" head={["Field", "Jobs shared", "Applications", "", "Per job"]} rows={byField.map((x) => [<b key="a">{x.v}</b>, x.jobs, x.n, <Bar key="b" value={x.n} max={maxField} tone="bg-emerald-500" />, (x.n / x.jobs).toFixed(1)])} />
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
          <h3 className="text-base font-bold text-slate-900">Last 8 weeks</h3><p className="mt-0.5 text-xs text-slate-500"><span className="inline-block h-2 w-2 rounded-full bg-violet-500" /> applications · <span className="inline-block h-2 w-2 rounded-full bg-amber-400" /> jobs shared</p>
          <div className="mt-4 flex h-40 items-end gap-2">{weeks.map((w) => (
            <div key={w.label} className="flex flex-1 flex-col items-center gap-1">
              <div className="flex h-32 w-full items-end justify-center gap-0.5"><div title={`${w.n} applications`} className="w-1/2 rounded-t bg-violet-500" style={{ height: `${(w.n / maxWeek) * 100}%` }} /><div title={`${w.jobs} jobs`} className="w-1/3 rounded-t bg-amber-400" style={{ height: `${(w.jobs / maxWeek) * 100}%` }} /></div>
              <span className="text-[10px] text-slate-500">{w.label}</span>
            </div>
          ))}</div>
        </section>
      </div>
    </div>
  );
}
