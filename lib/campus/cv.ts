import { createClient } from "@/lib/supabase/server";
import { fileName, toContent } from "@/lib/resume/content";
import { buildResumePdf } from "@/lib/resume/pdf";

type Client = Awaited<ReturnType<typeof createClient>>;

// The CV a student applied with, as a PDF: their own uploaded file, or the resume made on the platform.
// Only the placement team can read it (the database checks who is asking).
export async function applicationCv(supabase: Client, applicationId: string): Promise<{ name: string; data: Buffer } | null> {
  const { data } = await supabase.rpc("campus_application_cv", { p_application: applicationId });
  const row = (Array.isArray(data) ? data[0] : data) as { content: unknown; target_role: string | null; cv_path: string | null; student_name: string } | undefined;
  if (!row) return null;
  const person = String(row.student_name ?? "Student").replace(/\s*\(demo\)/i, "").trim();
  const safe = (s: string) => s.replace(/[^A-Za-z0-9 ._-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "CV";
  if (row.cv_path) {
    const { data: blob } = await supabase.storage.from("campus-cvs").download(row.cv_path);
    if (!blob) return null;
    return { name: `${safe(person)} - CV.pdf`, data: Buffer.from(await blob.arrayBuffer()) };
  }
  if (!row.content) return null;
  const content = toContent(row.content);
  const role = String(row.target_role ?? "Resume");
  return { name: `${safe(fileName(content, role))}.pdf`, data: Buffer.from(buildResumePdf(content, `${content.name || person} - ${role}`).file, "latin1") };
}
