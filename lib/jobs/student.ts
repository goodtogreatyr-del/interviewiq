import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { categorize } from "./mappers";
import { toContent, type ResumeRef } from "@/lib/resume/content";

export type StudentRow = { id: string; college_id: string; full_name: string; email: string | null; admission_year: number | null };

// The signed-in student, for the pages that belong to one student. Everybody else goes back to the job board.
// Resumes belong to the student, not to one app: with resumes set, the resume pages open even when the Job Search
// board is closed, because Opportunity Hub uses them too.
export async function getJobStudent(opts: { resumes?: boolean } = {}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: status } = await supabase.rpc("jobs_board_status");
  const info = (status ?? {}) as { role?: string | null; open?: boolean };
  if (info.role !== "student" || (!info.open && !opts.resumes)) redirect("/jobs");
  const { data: student } = await supabase.from("student_profiles").select("id, college_id, full_name, email, admission_year").eq("user_id", user.id).limit(1).maybeSingle();
  if (!student) redirect("/jobs");
  return { supabase, student: student as StudentRow };
}

type Client = Awaited<ReturnType<typeof createClient>>;
export async function loadResumeRefs(supabase: Client): Promise<ResumeRef[]> {
  const { data } = await supabase.from("student_resumes").select("id, target_role, content, origin").order("updated_at", { ascending: false });
  return (data ?? []).map((r) => ({ id: r.id as string, origin: r.origin === "campus" ? "campus" as const : "job_search" as const, target_role: String(r.target_role), skills: Object.values(toContent(r.content)).map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" "), field: categorize(String(r.target_role), []), content: toContent(r.content) }));
}
