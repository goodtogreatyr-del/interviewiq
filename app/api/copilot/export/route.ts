import { NextResponse } from "next/server";
import { getCompetencyGaps, getCopilotContext, getMyInterviewSnapshot, getPlacementSnapshot, rankStudents } from "@/lib/copilot/server";
import { buildXlsx, type WorkbookSheet } from "@/lib/copilot/xlsx";
import { aggregateByGroup, bandLabel, buildFocusList, buildLeaderboard, contextLabel, scoreBand, type CollegeReport, type Track } from "@/lib/growth";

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
  specialization_scores?: Array<{ interview_type: string; specialization: string; report_count: number; average_score: number | null }>;
  batch_scores?: Array<{ interview_type: string; batch_name: string; report_count: number; average_score: number | null }>;
  monthly_trend?: Array<{ month: string; report_count: number; average_score: number | null }>;
};

function array<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

type SessionBreakdown = {
  total_sessions: number;
  other_or_unclassified_sessions: number;
  by_type: {
    HR: { sessions: number; completed_sessions: number; saved_reports: number; sessions_without_saved_report: number; completed_sessions_awaiting_assessment: number };
    DOMAIN: { sessions: number; completed_sessions: number; saved_reports: number; sessions_without_saved_report: number; completed_sessions_awaiting_assessment: number };
  };
};

type RankedStudentRow = {
  rank: number;
  name: string;
  specialization: string | null;
  metric_score: number;
  report_count: number;
  most_recent_report: string;
};

function reportSheets(title: string, scope: string, period: string, analytics: Analytics, sessionBreakdown: SessionBreakdown, rankings: unknown): WorkbookSheet[] {
  const trackScores = array<{ interview_type: string; report_count: number; average_score: number | null }>(analytics.interview_type_scores);
  const averageFor = (type: string) => trackScores.find((item) => item.interview_type === type)?.average_score ?? "Insufficient data";
  type TrackRanking = { interview_type: "HR" | "DOMAIN"; eligible_students: number; ranking_status: string; sample_warning: string; ranked_students: RankedStudentRow[] };
  const rankingResult = rankings as { rankings_by_type?: TrackRanking[] } | null;
  const rankingGroups = rankingResult?.rankings_by_type ?? [];
  const rankingFor = (type: "HR" | "DOMAIN") => rankingGroups.find((group) => group.interview_type === type);
  const rankingInterpretationFor = (type: "HR" | "DOMAIN") => rankingFor(type)?.sample_warning ?? "No ranking data available.";
  const summary: (string | number | null)[][] = [
    ["INTERVIEWIQ — Placement Analysis"],
    ["Report", title],
    ["Generated at", new Date().toISOString()],
    ["Reporting period", period],
    ["Data scope", scope],
    ["Students visible", analytics.student_count ?? "Not available"],
    ["Total interview sessions", sessionBreakdown.total_sessions],
    ["HR interview sessions", sessionBreakdown.by_type.HR.sessions],
    ["Domain interview sessions", sessionBreakdown.by_type.DOMAIN.sessions],
    ["Other / unclassified sessions", sessionBreakdown.other_or_unclassified_sessions],
    ["HR sessions completed, awaiting assessment", sessionBreakdown.by_type.HR.completed_sessions_awaiting_assessment],
    ["Domain sessions completed, awaiting assessment", sessionBreakdown.by_type.DOMAIN.completed_sessions_awaiting_assessment],
    ["Total saved assessment reports", analytics.report_count ?? 0],
    ["HR saved assessment reports", sessionBreakdown.by_type.HR.saved_reports],
    ["Domain saved assessment reports", sessionBreakdown.by_type.DOMAIN.saved_reports],
    ["HR average saved report score / 100", averageFor("HR")],
    ["Domain average saved report score / 100", averageFor("DOMAIN")],
    ["Combined HR + Domain average", "Not calculated — the tracks use different rubrics and are not directly comparable."],
    ["HR ranking eligible students", rankingFor("HR")?.eligible_students ?? 0],
    ["HR ranking interpretation", rankingInterpretationFor("HR")],
    ["Domain ranking eligible students", rankingFor("DOMAIN")?.eligible_students ?? 0],
    ["Domain ranking interpretation", rankingInterpretationFor("DOMAIN")],
    ["Scoring note", "Scores are track-specific practice/readiness indicators, not hiring decisions."],
    ["Coverage note", "Only records visible to the signed-in user's current college and batch permissions are included."],
    ["Session/report distinction", "Sessions without a saved report remain sessions; completed ones are awaiting assessment, not scored zero or missing interviews."],
  ];
  const typeRows = [
    ["Interview type", "Recorded sessions", "Completed sessions awaiting assessment", "Saved reports", "Average saved report score / 100"],
    ["HR", sessionBreakdown.by_type.HR.sessions, sessionBreakdown.by_type.HR.completed_sessions_awaiting_assessment, sessionBreakdown.by_type.HR.saved_reports, averageFor("HR")],
    ["Domain", sessionBreakdown.by_type.DOMAIN.sessions, sessionBreakdown.by_type.DOMAIN.completed_sessions_awaiting_assessment, sessionBreakdown.by_type.DOMAIN.saved_reports, averageFor("DOMAIN")],
    ["Other / unclassified", sessionBreakdown.other_or_unclassified_sessions, "Not separately assessed", "Not available", "Not reported"],
  ];
  const competencyRows = [["Track", "Competency", "Assessment observations", "Average score / 100"], ...array<{ interview_type: string; competency: string; assessment_count: number; average_score: number | null }>(analytics.competency_scores).map((r) => [r.interview_type, r.competency, r.assessment_count, r.average_score])];
  const specializationRows = [["Interview type", "Specialization", "Report count", "Average score / 100"], ...array<{ interview_type: string; specialization: string; report_count: number; average_score: number | null }>(analytics.specialization_scores).map((r) => [r.interview_type, r.specialization, r.report_count, r.average_score])];
  const batchRows = [["Interview type", "Batch", "Report count", "Average score / 100"], ...array<{ interview_type: string; batch_name: string; report_count: number; average_score: number | null }>(analytics.batch_scores).map((r) => [r.interview_type, r.batch_name, r.report_count, r.average_score])];
  const trendRows = [["Month", "Report count"], ...array<{ month: string; report_count: number }>(analytics.monthly_trend).map((r) => [r.month, r.report_count])];
  const rankingRows: (string | number | null)[][] = [
    ["Interview type", "Rank (within track)", "Student", "Specialization", "Metric score / 100", "Reports in period", "Latest report date", "Sample interpretation"],
    ...rankingGroups.flatMap((group) => group.ranked_students.map((r) => [
      group.interview_type === "HR" ? "HR" : "Domain", r.rank, r.name, r.specialization ?? "Not specified",
      r.metric_score, r.report_count, r.most_recent_report, group.sample_warning,
    ])),
  ];

  return [
    { name: "Executive Summary", rows: summary },
    { name: "Track Comparison", rows: typeRows },
    { name: "Competencies", rows: competencyRows },
    { name: "Specializations", rows: specializationRows },
    { name: "Batches", rows: batchRows },
    { name: "Monthly Trend", rows: trendRows },
    { name: "Student Scores", rows: rankingRows },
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
      const periodDays = typeof body.periodDays === "number" && Number.isInteger(body.periodDays)
        ? Math.max(1, Math.min(365, body.periodDays)) : 90;
      const [placement, gaps, rankings] = await Promise.all([
        getPlacementSnapshot(auth.context),
        getCompetencyGaps(auth.context),
        rankStudents(auth.context, { metric: "latest_report_score", interview_type: null, period_days: periodDays, limit: 20 }),
      ]);
      const analytics = placement.analytics as Analytics | null;
      if (!analytics) throw new Error("No placement analytics are available for your authorized scope.");
      const period = `Last ${periodDays} days for student ranking; aggregate analytics are all-time plus rolling 12 months.`;
      sheets = reportSheets("Placement performance and interview analytics", placement.scope, period, analytics, placement.session_breakdown as SessionBreakdown, rankings);
      filename = "INTERVIEWIQ-placement-analysis.xlsx";
      const gapItems = (gaps.lowest_scoring_competencies ?? []) as Array<{ interview_type: string; competency: string; assessment_count: number; average_score: number | null }>;
      const { data: targeted } = await auth.context.supabase
        .from("interview_sessions")
        .select("id, interview_type, status, created_at, completed_at, interview_context, student_profiles!interview_sessions_student_college_fkey!inner(full_name, specialization)")
        .eq("college_id", auth.context.collegeId)
        .order("created_at", { ascending: false })
        .limit(1000);
      const targetedRows = ((targeted ?? []) as unknown as Array<{
        interview_type: string; status: string; created_at: string; completed_at: string | null;
        interview_context: Record<string, unknown> | null;
        student_profiles: { full_name: string; specialization: string | null } | { full_name: string; specialization: string | null }[] | null;
      }>).filter((row) => typeof row.interview_context?.target_role === "string" && row.interview_context.target_role)
        .map((row) => {
          const profile = Array.isArray(row.student_profiles) ? row.student_profiles[0] : row.student_profiles;
          return [
            profile?.full_name ?? "Student record unavailable",
            row.interview_type === "HR" ? "HR" : "Domain",
            String(row.interview_context?.target_role ?? ""),
            String(row.interview_context?.target_company ?? "Not specified"),
            row.status,
            (row.completed_at ?? row.created_at).slice(0, 10),
          ];
        });
      sheets.push({
        name: "Targeted Practice",
        rows: [["Student", "Interview type", "Target role", "Target company", "Status", "Date"], ...(targetedRows.length ? targetedRows : [["No role or company specific practice recorded yet", "", "", "", "", ""]])],
      });
      const { data: improvementData } = await auth.context.supabase
        .from("assessment_reports")
        .select("created_at, overall_score, rubric_scores, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(interview_type, student_id, interview_context, student_profiles!interview_sessions_student_college_fkey!inner(batch_id, full_name))")
        .eq("college_id", auth.context.collegeId)
        .order("created_at", { ascending: false })
        .limit(2000);
      const { data: batchData } = await auth.context.supabase.from("college_batches").select("id, name").eq("college_id", auth.context.collegeId);
      const batchNameById = new Map((batchData ?? []).map((b) => [b.id as string, b.name as string]));
      type SessionRel = { interview_type: string; student_id: string; interview_context: Record<string, unknown> | null; student_profiles: { batch_id: string | null; full_name: string | null } | { batch_id: string | null; full_name: string | null }[] | null };
      const collegeReports: CollegeReport[] = ((improvementData ?? []) as unknown as Array<{ created_at: string; overall_score: number | null; rubric_scores: Record<string, unknown> | null; interview_sessions: SessionRel | SessionRel[] | null }>).flatMap((row) => {
        const session = Array.isArray(row.interview_sessions) ? row.interview_sessions[0] : row.interview_sessions;
        if (!session || (session.interview_type !== "HR" && session.interview_type !== "DOMAIN")) return [];
        const profile = Array.isArray(session.student_profiles) ? session.student_profiles[0] : session.student_profiles;
        return [{
          created_at: row.created_at,
          track: session.interview_type as Track,
          studentId: session.student_id,
          studentName: profile?.full_name ?? "Student",
          batch: profile?.batch_id ? batchNameById.get(profile.batch_id) ?? "Assigned batch" : "No batch assigned",
          domain: contextLabel(session.interview_context, "specialization"),
          industry: contextLabel(session.interview_context, "industry"),
          rubric_scores: row.rubric_scores,
          overall_score: row.overall_score,
        }];
      });
      const improvementRows: Array<Array<string | number>> = [];
      const views: Array<[Track, "domain" | "industry" | "batch" | "all", string]> = [
        ["DOMAIN", "domain", "Domain"], ["DOMAIN", "industry", "Industry"], ["DOMAIN", "batch", "Batch"], ["HR", "batch", "Batch"], ["HR", "all", "Whole college"],
      ];
      for (const [track, by, viewLabel] of views) {
        for (const group of aggregateByGroup(collegeReports, track, by)) {
          for (const skill of group.skills) {
            if (skill.n === 0) continue;
            const action = group.actions.find((item) => item.key === skill.key);
            improvementRows.push([track === "HR" ? "HR" : "Domain", viewLabel, group.name, group.students, skill.label, skill.avg, skill.weakPct, action ? action.priority : "", action ? action.action : ""]);
          }
        }
      }
      const scoreCell = (value: number | null) => (value === null ? "" : { v: value, style: scoreBand(value) ?? undefined });
      const leaderboardSheet = (name: string, by: "domain" | "industry") => {
        const board = buildLeaderboard(collegeReports, by);
        const header = [by === "domain" ? "Domain" : "Industry track", "Rank in group", "Student", "Batch", by === "domain" ? "Industry track" : "Domain", "Latest Domain score", "Status", "Top 5", "Latest HR score", "Domain interviews", "Weakest skill", "Date"];
        const rows = board.map((row) => [
          row.group, row.rank, row.student, row.batch, by === "domain" ? row.industry : row.domain,
          scoreCell(row.score), { v: bandLabel(row.score), style: scoreBand(row.score) ?? undefined },
          row.rank <= 5 ? "Yes" : "", scoreCell(row.hrScore), row.interviews, row.weakest, row.date,
        ]);
        sheets.push({ name, rows: [header, ...(rows.length ? rows : [["No assessed domain interviews yet", "", "", "", "", "", "", "", "", "", "", ""]])] });
      };
      leaderboardSheet("Domain Leaderboard", "domain");
      leaderboardSheet("Industry Leaderboard", "industry");
      const focus = buildFocusList(collegeReports);
      sheets.push({
        name: "Needs Support",
        rows: [["Student", "Batch", "Track", "Domain", "Industry track", "Latest score", "Status", "Weakest skill", "Date"], ...(focus.length
          ? focus.map((row) => [row.student, row.batch, row.track, row.domain, row.industry, scoreCell(row.score), { v: bandLabel(row.score), style: scoreBand(row.score) ?? undefined }, row.weakest, row.date])
          : [["No student is currently below 60", "", "", "", "", "", "", "", ""]])],
      });
      sheets.push({
        name: "Improvement Areas",
        rows: [["Track", "Grouped by", "Group", "Students", "Skill", "Average score / 100", "% students below 60", "Priority", "Suggested faculty action"], ...(improvementRows.length ? improvementRows : [["No assessed interviews yet", "", "", "", "", "", "", "", ""]])],
      });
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
