import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { toContent } from "@/lib/resume/content";
import { HUB_NAME, JOB_COLUMNS, toJob } from "@/lib/campus/shared";
import HubClient, { type MyApplication, type MyResume } from "./hub-client";

export const dynamic = "force-dynamic";

// Opportunity Hub: the jobs the college's placement team found and pushed to students.
export default async function OpportunitiesPage({ searchParams }: { searchParams: Promise<{ apply?: string; tab?: string }> }) {
  const { apply, tab } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: member } = await supabase.from("college_memberships").select("college_id").eq("user_id", user.id).eq("role", "student").limit(1).maybeSingle();
  if (!member) redirect("/");
  const { data: student } = await supabase.from("student_profiles").select("id, college_id, full_name, email").eq("user_id", user.id).eq("college_id", member.college_id).limit(1).maybeSingle();
  if (!student) redirect("/");

  const [{ data: jobs }, { data: apps }, { data: resumes }, { data: college }] = await Promise.all([
    supabase.from("campus_jobs").select(JOB_COLUMNS).in("status", ["published", "closed"]).order("published_at", { ascending: false }).limit(300),
    supabase.from("campus_applications").select("id, job_id, status, created_at, updated_at, resume_id, cv_path, cv_name, phone").eq("student_id", student.id),
    supabase.from("student_resumes").select("id, target_role, content, origin, campus_job_id, updated_at").order("updated_at", { ascending: false }),
    supabase.from("colleges").select("name").eq("id", student.college_id).maybeSingle(),
  ]);

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 pb-24 pt-8 md:px-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/" className="text-sm font-semibold text-indigo-600">← All apps</Link>
        <div className="mt-4 text-xs font-bold uppercase tracking-[0.2em] text-violet-600">{HUB_NAME}</div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 md:text-3xl">Jobs your placement team found for you</h1>
        <p className="mt-1 text-sm text-slate-500">{String(college?.name ?? "")} · apply here with the right CV. Your placement team sends it to the employer.</p>
        <HubClient
          studentId={String(student.id)} collegeId={String(student.college_id)} studentName={String(student.full_name ?? "").replace(/\s*\(demo\)/i, "")} studentEmail={String(student.email ?? "")} collegeName={String(college?.name ?? "")}
          jobs={(jobs ?? []).map((r) => toJob(r as Record<string, unknown>))}
          applications={(apps ?? []).map((a) => ({ id: String(a.id), jobId: String(a.job_id), status: String(a.status), at: String(a.created_at), changed: String(a.updated_at), resumeId: a.resume_id ? String(a.resume_id) : null, file: Boolean(a.cv_path), cvPath: a.cv_path ? String(a.cv_path) : null, cvName: String(a.cv_name ?? ""), phone: String(a.phone ?? "") }) satisfies MyApplication)}
          resumes={(resumes ?? []).map((r) => ({ id: String(r.id), role: String(r.target_role), content: toContent(r.content), origin: r.origin === "campus" ? "campus" : "job_search", campusJobId: r.campus_job_id ? String(r.campus_job_id) : null, updated: String(r.updated_at) }) satisfies MyResume)}
          openApply={apply && /^[0-9a-f-]{36}$/i.test(apply) ? apply : null}
          startTab={tab ?? null}
        />
      </div>
    </main>
  );
}
