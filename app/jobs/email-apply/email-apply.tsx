"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CheckCircle2, Download, FileText, Mail, Send, XCircle } from "lucide-react";

export type MailJob = { id: string; role: string; company: string; emails: string[]; sent: string[]; best: string | null };
type Resume = { id: string; role: string; name: string; phone: string; email: string; degree: string; college: string; skills: string };
const FIELDS = "{role} {company} {name} {degree} {college} {skills} {phone} {email}";
// what each placeholder becomes, from the post and from the CV sent with it
export const fillMail = (t: string, job: { role: string; company: string }, r?: Resume) => t
  .replace(/ at \{college\}/g, r?.college ? " at {college}" : "").replace(/, with skills in \{skills\}/g, r?.skills ? ", with skills in {skills}" : "")
  .replaceAll("{role}", job.role).replaceAll("{company}", job.company).replaceAll("{name}", r?.name || "")
  .replaceAll("{degree}", r?.degree || "PGDM").replaceAll("{college}", r?.college || "my college").replaceAll("{skills}", r?.skills || "my field")
  .replaceAll("{phone}", r?.phone || "").replaceAll("{email}", r?.email || "").replace(/ \| \n/g, "\n").replace(/\n\| /g, "\n");
type Result = { id: string; to: string; ok: boolean; note: string };

const NOTICE: Record<string, string> = {
  connected: "Gmail is connected.", cancelled: "Gmail was not connected.", failed: "Gmail could not be connected. Please try again.",
  nosend: "Google did not give permission to send email. Please connect again and tick the permission to send email.", off: "Apply by email is not switched on yet. Please tell your placement team.",
};

// Four steps on one page: Gmail, resume, the email, send. Nothing leaves until the student presses Send.
export default function EmailApply({ jobs, resumes, gmail, ready, quota, here, studentName, notice }: { jobs: MailJob[]; resumes: Resume[]; gmail: string | null; ready: boolean; quota: { limit: number; left: number } | null; here: string; studentName: string; notice: string | null }) {
  const router = useRouter();
  // each post gets the CV that fits it best; a post with no fitting CV is not sent until the student picks or makes one
  const [cv, setCv] = useState<Record<string, string>>(() => Object.fromEntries(jobs.map((j) => [j.id, j.best ?? ""])));
  const [subject, setSubject] = useState(`Application for {role} - {name}`);
  const [body, setBody] = useState(`Dear Hiring Team at {company},\n\nI came across your LinkedIn post for the {role} position and would like to be considered for it. I am a {degree} student at {college}, with skills in {skills}.\n\nMy resume is attached for your review. I would welcome the chance to discuss how I can contribute to your team.\n\nThank you for your time.\n\nWarm regards,\n{name}\n{phone} | {email}`);
  const [chosen, setChosen] = useState<Record<string, string>>(() => Object.fromEntries(jobs.filter((j) => j.emails.some((e) => !j.sent.includes(e))).map((j) => [j.id, j.emails.find((e) => !j.sent.includes(e))!])));
  void studentName;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const picked = Object.entries(chosen).filter(([id, to]) => to && cv[id]);
  const over = quota !== null && picked.length > quota.left;
  const preview = useMemo(() => { const j = jobs.find((x) => chosen[x.id] && cv[x.id]); const r = j && resumes.find((x) => x.id === cv[j.id]); return j ? { subject: fillMail(subject, j, r), body: fillMail(body, j, r), to: chosen[j.id], cv: r?.role ?? "" } : null; }, [jobs, chosen, cv, resumes, subject, body]);

  async function disconnect() { await fetch("/api/gmail/disconnect", { method: "POST" }); router.refresh(); }
  async function sendAll() {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/gmail/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobs: picked.map(([id, to]) => ({ id, to, resume: cv[id] })), subject, body }) });
      const d = await res.json();
      if (!res.ok) setError(d.error ?? "It did not work. Please try again."); else { setResults(d.results as Result[]); router.refresh(); }
    } catch { setError("The connection was lost. Some emails may have gone; check My applications before sending again."); }
    setBusy(false);
  }

  const card = "rounded-2xl border border-slate-200 bg-white p-4 md:p-6";
  const step = (n: number, t: string) => <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><span className="grid h-6 w-6 place-items-center rounded-full bg-indigo-600 text-xs text-white">{n}</span>{t}</h2>;
  if (results) {
    const ok = results.filter((r) => r.ok).length;
    return (
      <section className={card}>
        <h2 className="text-lg font-bold text-slate-900">{ok} of {results.length} {results.length === 1 ? "email" : "emails"} sent from {gmail}</h2>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">{results.map((r) => { const j = jobs.find((x) => x.id === r.id); return <li key={`${r.id}${r.to}`} className="flex items-start gap-2 py-2">{r.ok ? <CheckCircle2 size={18} className="text-emerald-600" /> : <XCircle size={18} className="text-red-600" />}<span><b>{j?.role}</b> at {j?.company} · {r.to}<span className="block text-xs text-slate-500">{r.note}</span></span></li>; })}</ul>
        <p className="mt-3 text-xs text-slate-500">Sent emails are in the Sent folder of your Gmail, and these jobs are marked as applied in My applications.</p>
        <Link href="/jobs/applications" className="mt-4 inline-flex rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white">Go to My applications</Link>
      </section>
    );
  }
  return (
    <div className="space-y-4">
      {notice && NOTICE[notice] && <p role="status" className={`rounded-xl border px-4 py-3 text-sm ${notice === "connected" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{NOTICE[notice]}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <section className={card}>
        {step(1, "Your Gmail")}
        {!ready ? <p className="mt-2 text-sm text-slate-600">Apply by email is not switched on yet. Your placement team has to finish its Google setup first. You can still open each post and write to the address yourself.</p>
          : gmail ? <p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-700"><Mail size={16} className="text-emerald-600" /> Emails go from <b>{gmail}</b>. <button type="button" onClick={() => void disconnect()} className="text-xs font-semibold text-slate-500 underline">Disconnect</button></p>
          : <div className="mt-2 text-sm text-slate-600"><p>Connect your Gmail once. The app can then send emails that you approve, from your account. It cannot read your mail.</p><a href={`/api/gmail/connect?back=${encodeURIComponent(here)}`} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"><Mail size={16} /> Connect my Gmail</a></div>}
      </section>

      <section className={card}>
        {step(2, "Who gets it, with which CV")}
        <p className="mt-1 text-xs text-slate-500">The CV that fits each post best is chosen for you. Change it if you like.</p>
        {resumes.length === 0 && <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">You have no CV here yet. <Link href={`/jobs/resumes?back=${encodeURIComponent(here)}`} className="font-semibold underline">Make or upload my CV</Link>, then you come back here.</div>}
        <ul className="mt-2 divide-y divide-slate-100">{jobs.map((j) => (
          <li key={j.id} className="grid gap-2 py-3 text-sm md:grid-cols-[1fr_auto_auto] md:items-center">
            <span className="min-w-0"><b>{j.role}</b> <span className="text-slate-500">at {j.company}</span></span>
            {j.emails.length === 0 ? <span className="text-xs text-slate-500">No email in this post</span>
              : <select aria-label={`Email for ${j.role}`} value={chosen[j.id] ?? ""} onChange={(e) => setChosen({ ...chosen, [j.id]: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"><option value="">Do not send</option>{j.emails.map((e) => <option key={e} value={e} disabled={j.sent.includes(e)}>{e}{j.sent.includes(e) ? " (already sent)" : ""}</option>)}</select>}
            {j.emails.length > 0 && (resumes.length > 0 ? <span className="flex flex-wrap items-center gap-2">
              <select aria-label={`CV for ${j.role}`} value={cv[j.id] ?? ""} onChange={(e) => setCv({ ...cv, [j.id]: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"><option value="">Choose a CV</option>{resumes.map((r) => <option key={r.id} value={r.id}>{r.role}{r.id === j.best ? " (best match)" : ""}</option>)}</select>
              {!j.best && <Link href={`/jobs/resumes?role=${encodeURIComponent(j.role)}&back=${encodeURIComponent(here)}`} className="text-xs font-semibold text-indigo-700 underline">No {j.role} CV: make one</Link>}
            </span> : <Link href={`/jobs/resumes?role=${encodeURIComponent(j.role)}&back=${encodeURIComponent(here)}`} className="text-xs font-semibold text-indigo-700 underline">Make a {j.role} CV</Link>)}
          </li>))}</ul>
      </section>

      <section className={card}>
        {step(3, "Your email")}
        <p className="mt-1 text-xs text-slate-500">Words in curly brackets are filled in for each post from the post and the CV sent with it: {FIELDS}.</p>
        <label className="mt-3 block text-sm font-semibold text-slate-700">Subject<input value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /></label>
        <label className="mt-3 block text-sm font-semibold text-slate-700">Message<textarea value={body} rows={11} maxLength={4000} onChange={(e) => setBody(e.target.value)} className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm leading-6" /></label>
        {preview && <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-700"><p className="font-semibold">How the first one reads, to {preview.to}:</p><p className="mt-1 font-semibold">{preview.subject}</p><p className="whitespace-pre-line">{preview.body}</p><p className="mt-1 text-slate-500">Attached: your {preview.cv} CV as a PDF.</p></div>}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !ready || !gmail || picked.length === 0 || over} onClick={() => void sendAll()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"><Send size={16} /> {busy ? "Sending…" : `Send ${picked.length} ${picked.length === 1 ? "email" : "emails"} from my Gmail`}</button>
        {quota && <span className={`text-xs ${over ? "font-semibold text-red-700" : "text-slate-500"}`}>{over ? `You can send ${quota.left} more today. Untick some posts.` : `You can send ${quota.left} more today (limit ${quota.limit}).`}</span>}
      </div>
    </div>
  );
}
