import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildXlsx, type WorkbookCell } from "@/lib/copilot/xlsx";
import { teamMember } from "@/lib/campus/team";
import { STATUS_NAMES } from "@/lib/campus/shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

// Inbox download: every application (or one job's) with the student's contact details.
export async function GET(request: Request) {
  const supabase = await createClient();
  if (!(await teamMember(supabase))) return NextResponse.json({ error: "Placement-team access is required." }, { status: 403 });
  const job = new URL(request.url).searchParams.get("job");
  let q = supabase.from("campus_applications").select("id, job_id, student_id, phone, status, created_at, resume_id, cv_path").order("created_at", { ascending: false }).limit(5000);
  if (job && /^[0-9a-f-]{36}$/i.test(job)) q = q.eq("job_id", job);
  const { data: apps } = await q;
  const list = apps ?? [];
  const [{ data: jobs }, { data: people }] = await Promise.all([
    supabase.from("campus_jobs").select("id, company, position").in("id", [...new Set(list.map((a) => a.job_id))]),
    supabase.from("student_profiles").select("id, full_name, email, section, specialization").in("id", [...new Set(list.map((a) => a.student_id))]),
  ]);
  const j = new Map((jobs ?? []).map((x) => [String(x.id), x]));
  const p = new Map((people ?? []).map((x) => [String(x.id), x]));
  const rows: WorkbookCell[][] = list.map((a) => {
    const s = p.get(String(a.student_id)); const jb = j.get(String(a.job_id));
    return [String(s?.full_name ?? "").replace(/\s*\(demo\)/i, ""), String(a.phone ?? ""), String(s?.email ?? ""), String(jb?.company ?? ""), String(jb?.position ?? ""), day(String(a.created_at)), STATUS_NAMES[String(a.status)] ?? String(a.status), String(s?.section ?? ""), String(s?.specialization ?? ""), a.cv_path ? "Own PDF" : a.resume_id ? "Made on the platform" : "None"];
  });
  const name = job && j.get(job) ? `applications-${String(j.get(job)!.company).replace(/[^A-Za-z0-9]+/g, "-").slice(0, 30)}` : "campus-applications";
  return new NextResponse(new Uint8Array(buildXlsx([{ name: "Applications", rows: [["Name", "Phone", "Email", "Company", "Position", "Applied on", "Status", "Section", "Specialisation", "CV"], ...rows] }])), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"`, "Cache-Control": "private, no-store" },
  });
}
