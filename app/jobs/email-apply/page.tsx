import { redirect } from "next/navigation";
import JobShell from "../shell";
import EmailApply, { type MailJob } from "./email-apply";
import { getJobStudent, loadResumeRefs } from "@/lib/jobs/student";
import { insideJobs, uuidList } from "@/lib/jobs/board";
import { emailsIn } from "@/lib/jobs/contacts";
import { bestResume, cleanJobTitle, skillList, type ResumeRef } from "@/lib/resume/content";
import { gmailConfigured } from "@/lib/gmail";

export const dynamic = "force-dynamic";

export default async function EmailApplyPage({ searchParams }: { searchParams: Promise<{ ids?: string; from?: string; gmail?: string }> }) {
  const { ids: raw, from, gmail } = await searchParams;
  const back = insideJobs(from) ?? "/jobs?type=hot";
  const ids = uuidList(raw ?? "");
  const { supabase, student } = await getJobStudent();
  if (!ids.length) redirect(back);
  const [{ data: rows }, { data: sent }, resumes, { data: link }, { data: quota }] = await Promise.all([
    supabase.from("jobs").select("id, title, company, category, description").in("id", ids),
    supabase.from("email_applications").select("job_id, to_email, status").in("job_id", ids).eq("status", "sent"),
    loadResumeRefs(supabase),
    supabase.from("gmail_links").select("email").maybeSingle(),
    supabase.rpc("email_apply_status"),
  ]);
  const refs = resumes as ResumeRef[];
  // the CV that fits each post best: same role words first, then the same field
  const jobs: MailJob[] = (rows ?? []).map((j) => ({
    id: j.id as string, role: cleanJobTitle(String(j.title)), company: String(j.company), emails: emailsIn(String(j.description ?? "")),
    best: bestResume({ title: cleanJobTitle(String(j.title)), category: String(j.category ?? "other") }, refs)?.id ?? null,
    sent: (sent ?? []).filter((s) => s.job_id === j.id).map((s) => String(s.to_email)),
  })).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const cards = refs.map((r) => ({ id: r.id, role: r.origin === "campus" ? `${r.target_role} (Opportunity Hub)` : r.target_role, name: r.content.name, phone: r.content.phone, email: r.content.email, degree: r.content.education[0]?.degree ?? "", college: r.content.education[0]?.institute ?? "", skills: skillList(r.content.skills).slice(0, 3).join(", ") }));
  const here = `/jobs/email-apply?${new URLSearchParams({ ids: ids.join(","), ...(from && { from }) }).toString()}`;
  return (
    <JobShell active="hot" back={{ href: back, label: "Back to hot posts" }} title={`Apply by email to ${jobs.length} ${jobs.length === 1 ? "post" : "posts"}`} note="Your email goes from your own Gmail to the address the recruiter wrote in the post, with your resume attached. You read it before anything is sent.">
      <EmailApply jobs={jobs} resumes={cards} gmail={link ? String(link.email) : null} ready={gmailConfigured()} quota={(quota ?? null) as { limit: number; left: number } | null} here={here} studentName={String(student.full_name ?? "")} notice={gmail ?? null} />
    </JobShell>
  );
}
