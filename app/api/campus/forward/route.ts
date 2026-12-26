import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAppError } from "@/lib/errors";
import { accessToken, gmailConfigured, mime, open, send } from "@/lib/gmail";
import { buildXlsx, type WorkbookCell } from "@/lib/copilot/xlsx";
import { teamMember } from "@/lib/campus/team";
import { applicationCv } from "@/lib/campus/cv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_PER_EMAIL = 30;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

// Sends the chosen applications for one job to the employer, from the team member's own Gmail:
// one email with every CV attached and an Excel list of the students.
export async function POST(request: Request) {
  const supabase = await createClient();
  const me = await teamMember(supabase);
  if (!me) return NextResponse.json({ error: "Placement-team access is required." }, { status: 403 });
  if (!gmailConfigured()) return NextResponse.json({ error: "Sending from Gmail is not switched on yet. The Google settings are missing." }, { status: 503 });
  const b = await request.json().catch(() => ({}));
  const jobId = String(b.jobId ?? "");
  const to = String(b.to ?? "").trim();
  const subject = String(b.subject ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
  const body = String(b.body ?? "").trim().slice(0, 8000);
  const ids = (Array.isArray(b.applicationIds) ? b.applicationIds : []).map(String).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x));
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return NextResponse.json({ error: "Choose a job." }, { status: 400 });
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/.test(to)) return NextResponse.json({ error: "Enter the employer's email address." }, { status: 400 });
  if (!subject || body.length < 20) return NextResponse.json({ error: "Write a subject and a short message." }, { status: 400 });
  if (!ids.length) return NextResponse.json({ error: "Choose at least one student." }, { status: 400 });
  if (ids.length > MAX_PER_EMAIL) return NextResponse.json({ error: `Send at most ${MAX_PER_EMAIL} students in one email (Gmail limits the size). Send the rest in a second email.` }, { status: 400 });

  const { data: link } = await supabase.from("gmail_links").select("email, token_enc").eq("user_id", me.userId).maybeSingle();
  if (!link) return NextResponse.json({ error: "Connect your Gmail first." }, { status: 400 });
  const { data: job } = await supabase.from("campus_jobs").select("id, company, position").eq("id", jobId).maybeSingle();
  if (!job) return NextResponse.json({ error: "That job was not found." }, { status: 404 });
  const { data: apps } = await supabase.from("campus_applications").select("id, student_id, phone, created_at, status").eq("job_id", jobId).in("id", ids);
  const list = (apps ?? []).filter((a) => a.status !== "withdrawn");
  if (!list.length) return NextResponse.json({ error: "Those applications were not found." }, { status: 404 });
  const { data: people } = await supabase.from("student_profiles").select("id, full_name, email, section, specialization").in("id", list.map((a) => a.student_id));
  const who = new Map((people ?? []).map((p) => [String(p.id), p]));

  let access: string;
  try { access = await accessToken(open(String(link.token_enc))); } catch {
    return NextResponse.json({ error: "Your Gmail connection has expired. Connect Gmail again." }, { status: 401 });
  }
  const files: Array<{ name: string; data: Buffer; type?: string }> = [];
  const missing: string[] = [];
  for (const a of list) {
    const cv = await applicationCv(supabase, String(a.id));
    const name = String(who.get(String(a.student_id))?.full_name ?? "Student").replace(/\s*\(demo\)/i, "");
    if (cv) files.push({ ...cv, name: files.some((f) => f.name === cv.name) ? cv.name.replace(/\.pdf$/, ` (${files.length + 1}).pdf`) : cv.name }); else missing.push(name);
  }
  const rows: WorkbookCell[][] = list.map((a) => {
    const p = who.get(String(a.student_id));
    return [String(p?.full_name ?? "").replace(/\s*\(demo\)/i, ""), String(a.phone ?? ""), String(p?.email ?? ""), String(p?.specialization ?? ""), String(p?.section ?? ""), day(String(a.created_at))];
  });
  files.push({ name: `Applicants - ${String(job.company).replace(/[^A-Za-z0-9 ._-]+/g, " ").trim().slice(0, 40)}.xlsx`, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", data: Buffer.from(buildXlsx([{ name: "Applicants", rows: [["Name", "Phone", "Email", "Specialisation", "Section", "Applied on"], ...rows] }])) });
  const size = files.reduce((n, f) => n + f.data.length, 0);
  if (size > 22 * 1024 * 1024) return NextResponse.json({ error: "These CVs are too large for one email. Choose fewer students." }, { status: 413 });

  let gmailId = "";
  let failure: string | null = null;
  try { gmailId = await send(access, mime(to, subject, body, files)); } catch (e) { failure = e instanceof Error ? e.message.slice(0, 300) : "Failed"; }
  await supabase.from("campus_forwards").insert({ college_id: me.collegeId, job_id: jobId, to_email: to, subject, application_ids: list.map((a) => a.id), status: failure ? "failed" : "sent", error: failure, gmail_id: gmailId || null, sent_by: me.userId });
  if (failure) {
    await logAppError(supabase, "campus-forward", "Gmail send failed", failure);
    return NextResponse.json({ error: `Gmail did not send the email: ${failure}` }, { status: 502 });
  }
  // remember the employer's address for the next email about this job
  await supabase.from("campus_job_contacts").upsert({ job_id: jobId, college_id: me.collegeId, employer_email: to, updated_at: new Date().toISOString() }, { onConflict: "job_id" });
  const now = new Date().toISOString();
  await supabase.from("campus_applications").update({ status: "forwarded", forwarded_at: now, updated_at: now }).in("id", list.filter((a) => a.status === "applied").map((a) => a.id));
  return NextResponse.json({ ok: true, sent: list.length, from: link.email, missing });
}
