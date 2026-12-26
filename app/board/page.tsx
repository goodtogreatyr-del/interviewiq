import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { gmailConfigured } from "@/lib/gmail";
import { teamMember } from "@/lib/campus/team";
import { BOARD_NAME, HUB_NAME, JOB_COLUMNS, toJob } from "@/lib/campus/shared";
import BoardClient, { type Application, type Forward, type Person } from "./board-client";

export const dynamic = "force-dynamic";

// Campus Job Board: the placement team posts the jobs it sourced, pushes them to students after checking them,
// receives the applications and sends them to employers.
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ tab?: string; job?: string; gmail?: string }> }) {
  const { tab, job, gmail } = await searchParams;
  const supabase = await createClient();
  const me = await teamMember(supabase);
  if (!me) redirect("/");

  const [{ data: college }, { data: jobs }, { data: apps }, { data: forwards }, { data: link }, { data: contacts }] = await Promise.all([
    supabase.from("colleges").select("name").eq("id", me.collegeId).maybeSingle(),
    supabase.from("campus_jobs").select(JOB_COLUMNS).eq("college_id", me.collegeId).order("created_at", { ascending: false }).limit(500),
    supabase.from("campus_applications").select("id, job_id, student_id, phone, note, status, created_at, resume_id, cv_path, cv_name").eq("college_id", me.collegeId).order("created_at", { ascending: false }).limit(5000),
    supabase.from("campus_forwards").select("id, job_id, to_email, subject, application_ids, status, error, sent_at").eq("college_id", me.collegeId).order("sent_at", { ascending: false }).limit(300),
    supabase.from("gmail_links").select("email").eq("user_id", me.userId).maybeSingle(),
    supabase.from("campus_job_contacts").select("job_id, employer_email").eq("college_id", me.collegeId),
  ]);
  const hr = new Map((contacts ?? []).map((c) => [String(c.job_id), String(c.employer_email ?? "")]));
  // every student this team member may see, for names and for section and domain analysis
  const people: Person[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await supabase.from("student_profiles").select("id, full_name, email, section, specialization, user_id").eq("college_id", me.collegeId).order("id").range(from, from + 999);
    if (error) break;
    for (const s of data ?? []) people.push({ id: String(s.id), name: String(s.full_name ?? "").replace(/\s*\(demo\)/i, ""), email: String(s.email ?? ""), section: String(s.section ?? "").trim(), domain: String(s.specialization ?? "").trim(), joined: Boolean(s.user_id) });
    if ((data ?? []).length < 1000) break;
  }

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 pb-24 pt-8 md:px-10">
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="text-sm font-semibold text-indigo-600">← All apps</Link>
        <div className="mt-4 text-xs font-bold uppercase tracking-[0.2em] text-violet-600">{BOARD_NAME}</div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 md:text-3xl">Share the jobs you find with every student</h1>
        <p className="mt-1 text-sm text-slate-500">{String(college?.name ?? "")} · students see these jobs in <b>{HUB_NAME}</b> and apply there.</p>
        <BoardClient
          collegeId={me.collegeId} collegeName={String(college?.name ?? "")}
          jobs={(jobs ?? []).map((r) => ({ ...toJob(r as Record<string, unknown>), employer_email: hr.get(String(r.id)) ?? "" }))}
          applications={(apps ?? []).map((a) => ({ id: String(a.id), jobId: String(a.job_id), studentId: String(a.student_id), phone: String(a.phone ?? ""), note: String(a.note ?? ""), status: String(a.status), at: String(a.created_at), cv: a.cv_path ? "file" : a.resume_id ? "platform" : "none", cvName: String(a.cv_name ?? "") }) satisfies Application)}
          forwards={(forwards ?? []).map((f) => ({ id: String(f.id), jobId: String(f.job_id), to: String(f.to_email), subject: String(f.subject ?? ""), count: Array.isArray(f.application_ids) ? f.application_ids.length : 0, status: String(f.status), error: f.error ? String(f.error) : "", at: String(f.sent_at) }) satisfies Forward)}
          people={people}
          gmail={link ? String(link.email) : null} gmailReady={gmailConfigured()} gmailResult={gmail ?? null}
          startTab={tab ?? null} startJob={job ?? null}
        />
      </div>
    </main>
  );
}
