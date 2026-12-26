import JobShell from "../shell";
import ResumeList, { type ResumeCard } from "./resume-list";
import { getJobStudent } from "@/lib/jobs/student";
import { insideJobs } from "@/lib/jobs/board";
import { checksOf, EMPTY_EDUCATION, sameRole, titleRole, toContent } from "@/lib/resume/content";

export const dynamic = "force-dynamic";

export default async function ResumesPage({ searchParams }: { searchParams: Promise<{ role?: string; back?: string }> }) {
  const { role, back } = await searchParams;
  const { supabase, student } = await getJobStudent({ resumes: true });
  const [{ data, error }, { data: used }, { data: college }, { data: searches }] = await Promise.all([
    supabase.from("student_resumes").select("id, target_role, content, updated_at, origin, campus_jobs(company, position)").order("updated_at", { ascending: false }),
    supabase.from("job_student_actions").select("resume_id").eq("applied", true).not("resume_id", "is", null),
    supabase.from("colleges").select("name").eq("id", student.college_id).maybeSingle(),
    supabase.from("job_my_searches").select("role").order("searched_at", { ascending: false }).limit(2),
  ]);
  // the job the student came from first, then the latest searches: two choices in all
  const asked = titleRole(role ?? "");
  const recent = [asked, ...(searches ?? []).map((x) => titleRole(String(x.role)))].filter(Boolean).filter((r, i, all) => all.findIndex((x) => sameRole(x, r)) === i).slice(0, 2);
  const resumes: ResumeCard[] = (data ?? []).map((r) => {
    const checks = checksOf(toContent(r.content), String(r.target_role));
    const cj = (Array.isArray(r.campus_jobs) ? r.campus_jobs[0] : r.campus_jobs) as { company?: string; position?: string } | null;
    return { id: r.id as string, role: String(r.target_role), content: toContent(r.content), updated: String(r.updated_at), left: checks.filter((c) => !c.ok).length, used: (used ?? []).filter((u) => u.resume_id === r.id).length, origin: r.origin === "campus" ? "campus" : "job_search", madeFor: cj?.company ? `${cj.position} at ${cj.company}` : "" };
  });
  const start = toContent({ name: student.full_name.replace(/\s*\(demo\)/i, ""), email: student.email ?? "", education: [{ ...EMPTY_EDUCATION, degree: "PGDM", institute: String(college?.name ?? ""), year: student.admission_year ? `${student.admission_year} - ${student.admission_year + 2}` : "" }] });
  return (
    <JobShell active="resumes" title="My resumes" note="Make one resume for each kind of role, not one for each job. Applying to five sales jobs? The same Sales resume works for all five.">
      {error ? <p className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">Your resumes could not be loaded. Refresh the page.</p> : <ResumeList recent={recent} resumes={resumes} start={start} studentId={student.id} collegeId={student.college_id} askedRole={asked} back={insideJobs(back)} />}
    </JobShell>
  );
}
