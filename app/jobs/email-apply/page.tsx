import { redirect } from "next/navigation";
import JobShell from "../shell";
import EmailApply, { type MailJob } from "./email-apply";
import { getJobStudent } from "@/lib/jobs/student";
import { insideJobs, uuidList } from "@/lib/jobs/board";
import { emailsIn } from "@/lib/jobs/contacts";
import { cleanJobTitle, toContent } from "@/lib/resume/content";
import { gmailConfigured } from "@/lib/gmail";

export const dynamic = "force-dynamic";

export default async function EmailApplyPage({ searchParams }: { searchParams: Promise<{ ids?: string; from?: string; gmail?: string }> }) {
  const { ids: raw, from, gmail } = await searchParams;
  const back = insideJobs(from) ?? "/jobs?type=hot";
  const ids = uuidList(raw ?? "");
  const { supabase, student } = await getJobStudent();
  if (!ids.length) redirect(back);
  const [{ data: rows }, { data: sent }, { data: resumes }, { data: link }, { data: quota }] = await Promise.all([
    supabase.from("jobs").select("id, title, company, description").in("id", ids),
    supabase.from("email_applications").select("job_id, to_email, status").in("job_id", ids).eq("status", "sent"),
    supabase.from("student_resumes").select("id, target_role, content, updated_at").order("updated_at", { ascending: false }),
    supabase.from("gmail_links").select("email").maybeSingle(),
    supabase.rpc("email_apply_status"),
  ]);
  const jobs: MailJob[] = (rows ?? []).map((j) => ({
    id: j.id as string, role: cleanJobTitle(String(j.title)), company: String(j.company), emails: emailsIn(String(j.description ?? "")),
    sent: (sent ?? []).filter((s) => s.job_id === j.id).map((s) => String(s.to_email)),
  })).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const cards = (resumes ?? []).map((r) => { const c = toContent(r.content); return { id: r.id as string, role: String(r.target_role), name: c.name, phone: c.phone, email: c.email, summary: c.summary }; });
  const here = `/jobs/email-apply?${new URLSearchParams({ ids: ids.join(","), ...(from && { from }) }).toString()}`;
  return (
    <JobShell active="hot" back={{ href: back, label: "Back to hot posts" }} title={`Apply by email to ${jobs.length} ${jobs.length === 1 ? "post" : "posts"}`} note="Your email goes from your own Gmail to the address the recruiter wrote in the post, with your resume attached. You read it before anything is sent.">
      <EmailApply jobs={jobs} resumes={cards} gmail={link ? String(link.email) : null} ready={gmailConfigured()} quota={(quota ?? null) as { limit: number; left: number } | null} here={here} studentName={String(student.full_name ?? "")} notice={gmail ?? null} />
    </JobShell>
  );
}
