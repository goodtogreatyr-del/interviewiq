import { NextResponse } from "next/server";
import { getCompetencyGaps, getCopilotContext, getMyInterviewSnapshot, getPlacementSnapshot, rankStudents } from "@/lib/copilot/server";
import { buildXlsx, type WorkbookSheet } from "@/lib/copilot/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Analytics = {
  student_count?: number;
  session_count?: number;
  completed_sessions?: number;
  pending_sessions?: number;
  report_count?: number;
  average_score?: number | null;
  interview_type_scores?: Array<{ interview_type: string; report_count: number; average_score: number | null }>;
  competency_scores?: Array<{ interview_type: string; competency: string; assessment_count: number; average_score: number | null }>;
  specialization_scores?: Array<{ specialization: string; report_count: number; average_score: number | null }>;
  batch_scores?: Array<{ batch_name: string; report_count: number; average_score: number | null }>;
  monthly_trend?: Array<{ month: string; report_count: number; average_score: number | null }>;
};

function array<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

function reportSheets(title: string, scope: string, period: string, analytics: Analytics, rankings: unknown): WorkbookSheet[] {
  const summary: (string | number | null)[][] = [
    ["INTERVIEWIQ — Placement Analysis"],
    ["Report", title],
    ["Generated at", new Date().toISOString()],
    ["Reporting period", period],
    ["Data scope", scope],
    ["Students visible", analytics.student_count ?? "Not available"],
    ["Interview sessions", analytics.session_count ?? 0],
    ["Completed sessions", analytics.completed_sessions ?? 0],
    ["Pending / in progress", analytics.pending_sessions ?? 0],
    ["Saved assessment reports", analytics.report_count ?? 0],
    ["Average overall score", analytics.average_score ?? "Insufficient data"],
    ["Interpretation", "Scores are practice/readiness indicators, not hiring decisions."],
    ["Coverage note", "Only records visible to the signed-in user's current college and batch permissions are included."],
    ["Ranking note", "The top-student sheet uses latest saved report score within the selected period; students without reports are excluded."],
  ];
  const typeRows = [["Interview type", "Report count", "Average score / 100"], ...array<{ interview_type: string; report_count: number; average_score: number | null }>(analytics.interview_type_scores).map((r) => [r.interview_type, r.report_count, r.average_score])];
  const competencyRows = [["Track", "Competency", "Assessment observations", "Average score / 100"], ...array<{ interview_type: string; competency: string; assessment_count: number; average_score: number | null }>(analytics.competency_scores).map((r) => [r.interview_type, r.competency, r.assessment_count, r.average_score])];
  const specializationRows = [["Specialization", "Report count", "Average score / 100"], ...array<{ specialization: string; report_count: number; average_score: number | null }>(analytics.specialization_scores).map((r) => [r.specialization, r.report_count, r.average_score])];
  const batchRows = [["Batch", "Report count", "Average score / 100"], ...array<{ batch_name: string; report_count: number; average_score: number | null }>(analytics.batch_scores).map((r) => [r.batch_name, r.report_count, r.average_score])];
  const trendRows = [["Month", "Report count", "Average score / 100"], ...array<{ month: string; report_count: number; average_score: number | null }>(analytics.monthly_trend).map((r) => [r.month, r.report_count, r.average_score])];
  const rankingRows = [["Rank", "Student", "Specialization", "Metric score / 100", "Reports in period", "Latest report date", "Metric definition"], ...array<{
    rank: number; name: string; specialization: string | null; metric_score: number; report_count: number; most_recent_report: string;
  }>((rankings as { ranked_students?: unknown[] } | null)?.ranked_students).map((r) => [
    r.rank, r.name, r.specialization ?? "Not specified", r.metric_score, r.report_count, r.most_recent_report, "Latest saved assessment report score",
  ])];

  return [
    { name: "Executive Summary", rows: summary },
    { name: "Track Comparison", rows: typeRows },
    { name: "Competencies", rows: competencyRows },
    { name: "Specializations", rows: specializationRows },
    { name: "Batches", rows: batchRows },
    { name: "Monthly Trend", rows: trendRows },
    { name: "Top Students", rows: rankingRows },
  ];
}

function studentSheets(snapshot: Awaited<ReturnType<typeof getMyInterviewSnapshot>>): WorkbookSheet[] {
  const interviews = snapshot.recent_interviews;
  const reports = interviews.filter((item) => item.report);
  const summary: (string | number | null)[][] = [
    ["INTERVIEWIQ — Personal Interview Report"],
    ["Student", snapshot.student.name],
    ["Specialization", snapshot.student.specialization ?? "Not specified"],
    ["Admission year", snapshot.student.admission_year ?? "Not specified"],
    ["Generated at", new Date().toISOString()],
    ["Interview records included", snapshot.totals.interviews],
    ["Completed interviews", snapshot.totals.completed],
    ["Saved assessment reports", snapshot.totals.reports],
    ["Completed sessions awaiting assessment", snapshot.totals.awaiting_assessment],
    ["Important", "Practice/readiness indicators only; not a hiring decision."],
  ];
  const history = [[
    "Interview type", "Status", "Completed at", "Specialization", "Industry", "Overall score / 100", "Feedback",
  ], ...interviews.map((item) => [
    item.interview_type,
    item.status,
    item.completed_at ?? "",
    String(item.context?.specialization ?? ""),
    String(item.context?.industry ?? ""),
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
      const periodDays = typeof body.periodDays === "number" && Number.isInteger(body.periodDays)
        ? Math.max(1, Math.min(365, body.periodDays)) : 90;
      const [placement, gaps, rankings] = await Promise.all([
        getPlacementSnapshot(auth.context),
        getCompetencyGaps(auth.context),
        rankStudents(auth.context, { metric: "latest_report_score", period_days: periodDays, limit: 20 }),
      ]);
      const analytics = placement.analytics as Analytics | null;
      if (!analytics) throw new Error("No placement analytics are available for your authorized scope.");
      const period = `Last ${periodDays} days for student ranking; aggregate analytics are all-time plus rolling 12 months.`;
      sheets = reportSheets("Placement performance and interview analytics", placement.scope, period, analytics, rankings);
      filename = "INTERVIEWIQ-placement-analysis.xlsx";
      const gapItems = (gaps.lowest_scoring_competencies ?? []) as Array<{ interview_type: string; competency: string; assessment_count: number; average_score: number | null }>;
      sheets.splice(3, 0, {
        name: "Priority Gaps",
        rows: [["Track", "Competency", "Assessment observations", "Average score / 100"], ...gapItems.map((item) => [item.interview_type, item.competency, item.assessment_count, item.average_score])],
      });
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
