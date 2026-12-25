import { redirect } from "next/navigation";
import JobShell from "../shell";
import ApplyQueue, { type QueueJob } from "./apply-queue";
import { titleRole } from "@/lib/resume/content";
import { getJobStudent, loadResumeRefs } from "@/lib/jobs/student";
import { jobTerms } from "@/lib/resume/keywords";
import { insideJobs, uuidList } from "@/lib/jobs/board";

export const dynamic = "force-dynamic";

export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ ids?: string | string[]; role?: string; from?: string }> }) {
  const { ids: raw, role: searched, from } = await searchParams;
  const role = titleRole(String(searched ?? "").replace(/[^\p{L}\p{N} +#&'./-]/gu, " "));
  const back = insideJobs(from) ?? "/jobs";
  const ids = uuidList(Array.isArray(raw) ? raw.join(",") : raw ?? "");
  const { supabase, student } = await getJobStudent();
  if (!ids.length) redirect("/jobs");
  const [{ data: rows }, { data: acts }, resumes] = await Promise.all([
    supabase.from("jobs").select("id, title, company, city, portal, category, skills, description").in("id", ids),
    supabase.from("job_student_actions").select("job_id, applied").in("job_id", ids),
    loadResumeRefs(supabase),
  ]);
  const done = new Set((acts ?? []).filter((a) => a.applied).map((a) => a.job_id as string));
  const jobs = (rows ?? []).map(({ description, ...j }) => ({ ...j, skills: Array.isArray(j.skills) ? j.skills : [], terms: jobTerms({ title: String(j.title), skills: Array.isArray(j.skills) ? j.skills : [], description: description ? String(description) : null }), applied: done.has(j.id as string) }) as QueueJob).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return (
    <JobShell active="regular" back={{ href: back, label: "Back to jobs" }} title={jobs.length === 1 ? "Apply to this job" : `Apply to ${jobs.length} ${role ? `${role} ` : ""}jobs, one after another`} note="Each portal needs your own sign-in, so you press Apply there yourself. We open each job, give you the right resume and remember where you applied.">
      {jobs.length ? <ApplyQueue jobs={jobs} resumes={resumes} role={role} back={back} studentId={student.id} collegeId={student.college_id} /> : <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">These jobs are no longer listed. Go back and choose others.</p>}
    </JobShell>
  );
}
