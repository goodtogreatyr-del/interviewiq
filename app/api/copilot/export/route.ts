import { NextResponse } from "next/server";
import { getCopilotContext, getMyInterviewSnapshot, getPlacementSnapshot } from "@/lib/copilot/server";
import { buildXlsx, type WorkbookSheet } from "@/lib/copilot/xlsx";
import { studentDetailsSheet, summarySheet, type Analytics, type SessionBreakdown } from "@/lib/copilot/placement-workbook";
import { buildStudentRows, contextLabel, type CollegeReport, type Track } from "@/lib/growth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function studentSheets(snapshot: Awaited<ReturnType<typeof getMyInterviewSnapshot>>): WorkbookSheet[] {
  const interviews = snapshot.recent_interviews;
  const reports = interviews.filter((item) => item.report);
  const summary: (string | number | null)[][] = [
    ["INTERVIEWIQ — Personal Interview Report"],
    ["Student", snapshot.student.name],
    ["Domain", snapshot.student.specialization ?? "Not specified"],
    ["Section", snapshot.student.section ?? "Not set"],
    ["Admission year", snapshot.student.admission_year ?? "Not specified"],
    ["Generated at", new Date().toISOString()],
    ["Interview records included", snapshot.totals.interviews],
    ["Completed interviews", snapshot.totals.completed],
    ["Saved assessment reports", snapshot.totals.reports],
    ["Completed sessions awaiting assessment", snapshot.totals.awaiting_assessment],
    ["Important", "Practice/readiness indicators only; not a hiring decision."],
  ];
  const history = [[
    "Interview type", "Status", "Completed at", "Specialization", "Industry", "Target role", "Target company", "Overall score / 100", "Feedback",
  ], ...interviews.map((item) => [
    item.interview_type,
    item.status,
    item.completed_at ?? "",
    String(item.context?.specialization_other ?? item.context?.specialization ?? ""),
    String(item.context?.industry_other ?? item.context?.industry ?? ""),
    String(item.context?.target_role ?? ""),
    String(item.context?.target_company ?? ""),
    item.report?.overall_score ?? "",
    item.report?.feedback ?? "No saved assessment",
  ])];
  const competencyRows = [["Interview type", "Competency", "Score / 100"], ...reports.flatMap((item) =>
    Object.entries(item.report?.rubric_scores ?? {}).map(([key, score]) => [item.interview_type, key, score])
  )];
  return [
    { name: "My Summary", rows: summary },
    { name: "Interview History", rows: history },
    { name: "Competencies", rows: competencyRows },
  ];
}

export async function POST(request: Request) {
  const auth = await getCopilotContext();
  if (!auth.ok) return auth.response;

  let body: { periodDays?: number };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid export request." }, { status: 400 }); }

  try {
    let sheets: WorkbookSheet[];
    let filename: string;
    if (auth.context.role === "student") {
      const snapshot = await getMyInterviewSnapshot(auth.context);
      sheets = studentSheets(snapshot);
      filename = "INTERVIEWIQ-my-interview-report.xlsx";
    } else {
      const placement = await getPlacementSnapshot(auth.context);
      const analytics = placement.analytics as Analytics | null;
      if (!analytics) throw new Error("No placement analytics are available for your authorized scope.");
      filename = "INTERVIEWIQ-placement-analysis.xlsx";
      const { data: reportData } = await auth.context.supabase
        .from("assessment_reports")
        .select("created_at, overall_score, rubric_scores, presence_scores, presence_overall, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(interview_type, student_id, interview_context, student_profiles!interview_sessions_student_college_fkey!inner(batch_id, full_name, section))")
        .eq("college_id", auth.context.collegeId)
        .order("created_at", { ascending: false })
        .limit(2000);
      const { data: batchData } = await auth.context.supabase.from("college_batches").select("id, name").eq("college_id", auth.context.collegeId);
      const batchNameById = new Map((batchData ?? []).map((b) => [b.id as string, b.name as string]));
      type SessionRel = { interview_type: string; student_id: string; interview_context: Record<string, unknown> | null; student_profiles: { batch_id: string | null; full_name: string | null; section: string | null } | { batch_id: string | null; full_name: string | null; section: string | null }[] | null };
      const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
      const collegeReports: CollegeReport[] = ((reportData ?? []) as unknown as Array<{ created_at: string; overall_score: number | null; rubric_scores: Record<string, unknown> | null; presence_scores: Record<string, unknown> | null; presence_overall: number | null; interview_sessions: SessionRel | SessionRel[] | null }>).flatMap((row) => {
        const session = Array.isArray(row.interview_sessions) ? row.interview_sessions[0] : row.interview_sessions;
        if (!session || (session.interview_type !== "HR" && session.interview_type !== "DOMAIN")) return [];
        const profile = Array.isArray(session.student_profiles) ? session.student_profiles[0] : session.student_profiles;
        const company = text(session.interview_context?.target_company);
        return [{
          created_at: row.created_at,
          track: session.interview_type as Track,
          studentId: session.student_id,
          studentName: profile?.full_name ?? "Student",
          targetRole: text(session.interview_context?.target_role),
          targetCompany: company && company !== "Not specified" ? company : "",
          batch: profile?.batch_id ? batchNameById.get(profile.batch_id) ?? "Assigned batch" : "No batch assigned",
          section: profile?.section ?? "Not set",
          domain: contextLabel(session.interview_context, "specialization"),
          industry: contextLabel(session.interview_context, "industry"),
          rubric_scores: row.rubric_scores,
          presence_scores: row.presence_scores,
          presence_overall: row.presence_overall,
          overall_score: row.overall_score,
        }];
      });
      sheets = [
        studentDetailsSheet(buildStudentRows(collegeReports)),
        summarySheet(collegeReports, analytics, placement.session_breakdown as SessionBreakdown, placement.scope),
      ];
    }

    const workbook = buildXlsx(sheets);
    return new NextResponse(new Uint8Array(workbook), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("Copilot workbook export failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not prepare the workbook." }, { status: 422 });
  }
}
