import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAppError } from "@/lib/errors";
import { accessToken, gmailConfigured, mime, open, send } from "@/lib/gmail";
import { emailsIn } from "@/lib/jobs/contacts";
import { cleanJobTitle, fileName, skillList, toContent } from "@/lib/resume/content";
import { buildResumePdf } from "@/lib/resume/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Body = { jobs?: Array<{ id: string; to: string; resume: string }>; subject?: string; body?: string };
type Cv = { id: string; role: string; content: ReturnType<typeof toContent>; file: { name: string; data: Buffer } };
// the same words the page shows: from the post and from the CV sent with it
const fill = (t: string, job: { role: string; company: string }, cv: Cv) => t
  .replace(/ at \{college\}/g, cv.content.education[0]?.institute ? " at {college}" : "").replace(/, with skills in \{skills\}/g, skillList(cv.content.skills).length ? ", with skills in {skills}" : "")
  .replaceAll("{role}", job.role).replaceAll("{company}", job.company).replaceAll("{name}", cv.content.name)
  .replaceAll("{degree}", cv.content.education[0]?.degree || "PGDM").replaceAll("{college}", cv.content.education[0]?.institute || "my college")
  .replaceAll("{skills}", skillList(cv.content.skills).slice(0, 3).join(", ") || "my field").replaceAll("{phone}", cv.content.phone).replaceAll("{email}", cv.content.email)
  .replace(/ \| \n/g, "\n").replace(/\n\| /g, "\n");

// POST: sends the student's application, from their own Gmail, to the address written in each chosen hiring post.
// Only addresses found in the post are accepted, each job once, within the daily limit the placement team sets.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!gmailConfigured()) return NextResponse.json({ error: "Apply by email is not switched on yet. Please tell your placement team." }, { status: 503 });
  const b = await request.json().catch(() => ({})) as Body;
  const picks = (b.jobs ?? []).filter((j) => /^[0-9a-f-]{36}$/i.test(j.id) && /^[0-9a-f-]{36}$/i.test(j.resume ?? "") && typeof j.to === "string").slice(0, 15);
  const subject = String(b.subject ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 150);
  const text = String(b.body ?? "").trim().slice(0, 4000);
  if (!picks.length || subject.length < 5 || text.length < 30) return NextResponse.json({ error: "Choose the jobs and a resume, and write the email first." }, { status: 400 });

  const { data: link } = await supabase.from("gmail_links").select("email, token_enc").eq("user_id", user.id).maybeSingle();
  if (!link) return NextResponse.json({ error: "Connect your Gmail first." }, { status: 400 });
  // row level security returns only the student's own CVs; each is made into a PDF once
  const { data: rows } = await supabase.from("student_resumes").select("id, target_role, content").in("id", [...new Set(picks.map((p) => p.resume))]);
  const cvs = new Map<string, Cv>((rows ?? []).map((r) => { const content = toContent(r.content); const role = String(r.target_role); return [r.id as string, { id: r.id as string, role, content, file: { name: `${fileName(content, role)}.pdf`, data: Buffer.from(buildResumePdf(content, `${content.name || "Resume"} - ${role}`).file, "latin1") } }]; }));

  let access: string;
  try { access = await accessToken(open(String(link.token_enc))); } catch {
    return NextResponse.json({ error: "Your Gmail permission has ended. Please connect Gmail again." }, { status: 401 });
  }
  const { data: jobs } = await supabase.from("jobs").select("id, title, company, description").in("id", picks.map((p) => p.id));
  const results: Array<{ id: string; to: string; ok: boolean; note: string }> = [];
  for (const p of picks) {
    const job = (jobs ?? []).find((j) => j.id === p.id);
    const to = p.to.toLowerCase().trim();
    if (!job || !emailsIn(String(job.description ?? "")).includes(to)) { results.push({ id: p.id, to, ok: false, note: "This address is not in the post." }); continue; }
    const cv = cvs.get(p.resume);
    if (!cv) { results.push({ id: p.id, to, ok: false, note: "That CV was not found." }); continue; }
    const vars = { role: cleanJobTitle(String(job.title)), company: String(job.company) };
    const subj = fill(subject, vars, cv);
    const { data: slot, error: slotError } = await supabase.rpc("email_apply_begin", { p_job: p.id, p_to: to, p_resume: cv.id, p_subject: subj });
    if (slotError) { results.push({ id: p.id, to, ok: false, note: "Could not start." }); continue; }
    if (!slot) { results.push({ id: p.id, to, ok: false, note: "Already sent, or today's email limit is used up." }); continue; }
    try {
      const id = await send(access, mime(to, subj, fill(text, vars, cv), cv.file));
      await supabase.rpc("email_apply_end", { p_id: slot, p_ok: true, p_error: null, p_gmail_id: id });
      await supabase.rpc("job_mark_applied", { p_job_id: p.id, p_applied: true, p_resume_id: cv.id });
      results.push({ id: p.id, to, ok: true, note: "Sent" });
    } catch (e) {
      const msg = e instanceof Error ? e.message.slice(0, 200) : "Failed";
      await supabase.rpc("email_apply_end", { p_id: slot, p_ok: false, p_error: msg, p_gmail_id: null });
      await logAppError(supabase, "gmail-send", msg, "");
      results.push({ id: p.id, to, ok: false, note: "Gmail did not send it." });
    }
    await new Promise((r) => setTimeout(r, 400)); // gentle pace, so Gmail does not see a burst
  }
  return NextResponse.json({ results, from: link.email });
}
