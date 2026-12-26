import { redirect } from "next/navigation";
import JobShell from "../../shell";
import ResumeEditor from "./resume-editor";
import { getJobStudent } from "@/lib/jobs/student";
import { roleKeywords } from "@/lib/resume/keywords";
import { toContent } from "@/lib/resume/content";
import { insideJobs } from "@/lib/jobs/board";

export const dynamic = "force-dynamic";

export default async function ResumePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ back?: string; step?: string }> }) {
  const { id } = await params;
  const { back, step } = await searchParams;
  const startStep = step && /^[0-4]$/.test(step) ? Number(step) : undefined;
  const { supabase } = await getJobStudent({ resumes: true });
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/jobs/resumes");
  const { data } = await supabase.from("student_resumes").select("id, target_role, content").eq("id", id).maybeSingle();
  if (!data) redirect("/jobs/resumes");
  const keywords = await roleKeywords(supabase, String(data.target_role));
  const inside = insideJobs(back);
  return (
    <JobShell active="resumes" wide back={{ href: inside ?? "/jobs/resumes", label: inside ? "Back to the job" : "My resumes" }} title={`${data.target_role} resume`} note="Fill in one part at a time. Everything is saved as you type.">
      <ResumeEditor id={id} role={String(data.target_role)} keywords={keywords} initial={toContent(data.content)} back={inside} startStep={startStep} />
    </JobShell>
  );
}
