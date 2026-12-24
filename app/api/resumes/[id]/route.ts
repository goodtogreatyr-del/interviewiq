import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fileName, toContent } from "@/lib/resume/content";
import { buildResumeDocx } from "@/lib/resume/docx";
import { buildResumePdf } from "@/lib/resume/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Downloads one resume as PDF or Word. Row level security returns a resume only to the student who owns it.
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Resume not found." }, { status: 404 });
  const { data } = await supabase.from("student_resumes").select("target_role, content").eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "Resume not found." }, { status: 404 });

  const content = toContent(data.content);
  const role = String(data.target_role);
  const name = fileName(content, role);
  const title = `${content.name || "Resume"} - ${role}`;
  const word = request.nextUrl.searchParams.get("format") === "docx";
  const body = word ? buildResumeDocx(content, title) : Buffer.from(buildResumePdf(content, title).file, "latin1");
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": word ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf",
      "Content-Disposition": `attachment; filename="${name}.${word ? "docx" : "pdf"}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
