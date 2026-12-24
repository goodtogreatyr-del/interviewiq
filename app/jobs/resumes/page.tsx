import JobShell from "../shell";
import ResumeList, { type ResumeCard } from "./resume-list";
import { getJobStudent } from "@/lib/jobs/student";
import { checksOf, EMPTY_EDUCATION, toContent } from "@/lib/resume/content";

export const dynamic = "force-dynamic";
const inside = (v: string | undefined) => (v && /^\/jobs(\/|\?|$)/.test(v) ? v : null); // only our own job pages

export default async function ResumesPage({ searchParams }: { searchParams: Promise<{ role?: string; back?: string }> }) {
  const { role, back } = await searchParams;
  const { supabase, student } = await getJobStudent();
  const [{ data, error }, { data: used }, { data: college }] = await Promise.all([
    supabase.from("student_resumes").select("id, target_role, content, updated_at").order("updated_at", { ascending: false }),
    supabase.from("job_student_actions").select("resume_id").eq("applied", true).not("resume_id", "is", null),
    supabase.from("colleges").select("name").eq("id", student.college_id).maybeSingle(),
  ]);
  const resumes: ResumeCard[] = (data ?? []).map((r) => {
    const checks = checksOf(toContent(r.content), String(r.target_role));
    return { id: r.id as string, role: String(r.target_role), content: toContent(r.content), updated: String(r.updated_at), left: checks.filter((c) => !c.ok).length, used: (used ?? []).filter((u) => u.resume_id === r.id).length };
  });
  const start = toContent({ name: student.full_name.replace(/\s*\(demo\)/i, ""), email: student.email ?? "", education: [{ ...EMPTY_EDUCATION, institute: String(college?.name ?? ""), year: student.admission_year ? `${student.admission_year} - ${student.admission_year + 2}` : "" }] });
  return (
    <JobShell active="resumes" title="My resumes" note="Make one resume for each kind of role, not one for each job. Applying to five sales jobs? The same Sales resume works for all five.">
      {error ? <p className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">Your resumes could not be loaded. Refresh the page.</p> : <ResumeList resumes={resumes} start={start} studentId={student.id} collegeId={student.college_id} askedRole={(role ?? "").slice(0, 60)} back={inside(back)} />}
    </JobShell>
  );
}
