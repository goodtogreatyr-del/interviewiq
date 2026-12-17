import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type CopilotRole = "student" | "placement_staff" | "placement_head" | "college_admin";
export type CopilotContext = {
  supabase: SupabaseClient;
  user: User;
  role: CopilotRole;
  collegeId: string;
};

const ROLES: CopilotRole[] = ["student", "placement_staff", "placement_head", "college_admin"];

export async function getCopilotContext(): Promise<
  { ok: true; context: CopilotContext } |
  { ok: false; response: NextResponse }
> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, response: NextResponse.json({ error: "Please sign in to use INTERVIEWIQ Copilot." }, { status: 401 }) };
  }

  const { data: memberships, error } = await supabase
    .from("college_memberships")
    .select("college_id, role")
    .eq("user_id", user.id)
    .in("role", ROLES)
    .limit(2);

  if (error) {
    return { ok: false, response: NextResponse.json({ error: "Your college access could not be verified." }, { status: 403 }) };
  }
  if (!memberships?.length) {
    return { ok: false, response: NextResponse.json({ error: "An active college membership is required." }, { status: 403 }) };
  }
  if (memberships.length !== 1) {
    return { ok: false, response: NextResponse.json({ error: "This account belongs to more than one college. Select an institution before using Copilot." }, { status: 409 }) };
  }

  const role = memberships[0].role as CopilotRole;
  if (!ROLES.includes(role)) {
    return { ok: false, response: NextResponse.json({ error: "This role is not enabled for Copilot." }, { status: 403 }) };
  }

  return { ok: true, context: { supabase, user, role, collegeId: memberships[0].college_id } };
}

type InterviewRow = {
  id: string;
  interview_type: string;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  interview_context: Record<string, unknown> | null;
};

type ReportRow = {
  id: string;
  interview_id: string;
  overall_score: number | null;
  rubric_scores: Record<string, number>;
  feedback: string | null;
  strengths: string[] | null;
  improvement_areas: string[] | null;
  recommendations: string[] | null;
  created_at: string;
};

export async function getMyInterviewSnapshot(context: CopilotContext) {
  const { supabase, user, collegeId } = context;
  const { data: profile, error: profileError } = await supabase
    .from("student_profiles")
    .select("id, full_name, specialization, admission_year, batch_id")
    .eq("college_id", collegeId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (profileError || !profile) throw new Error("Your student profile could not be loaded.");

  const { data: sessions, error: sessionsError } = await supabase
    .from("interview_sessions")
    .select("id, interview_type, status, started_at, completed_at, created_at, interview_context")
    .eq("college_id", collegeId)
    .eq("student_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (sessionsError) throw new Error("Your interview history could not be loaded.");

  const ids = (sessions ?? []).map((item) => item.id);
  let reports: ReportRow[] = [];
  if (ids.length) {
    const result = await supabase
      .from("assessment_reports")
      .select("id, interview_id, overall_score, rubric_scores, feedback, strengths, improvement_areas, recommendations, created_at")
      .eq("college_id", collegeId)
      .in("interview_id", ids)
      .order("created_at", { ascending: false })
      .limit(30);
    if (result.error) throw new Error("Your assessment reports could not be loaded.");
    reports = (result.data ?? []) as ReportRow[];
  }

  const reportByInterview = new Map(reports.map((report) => [report.interview_id, report]));
  const sessionRows = (sessions ?? []) as InterviewRow[];
  return {
    scope: "signed-in student's own records",
    student: {
      name: profile.full_name,
      specialization: profile.specialization,
      admission_year: profile.admission_year,
    },
    totals: {
      interviews: sessionRows.length,
      completed: sessionRows.filter((row) => row.status === "completed").length,
      reports: reports.length,
      awaiting_assessment: sessionRows.filter((row) => row.status === "completed" && !reportByInterview.has(row.id)).length,
    },
    recent_interviews: sessionRows.slice(0, 12).map((row) => {
      const report = reportByInterview.get(row.id);
      return {
        interview_type: row.interview_type,
        status: row.status,
        completed_at: row.completed_at,
        context: row.interview_context,
        report: report ? {
          overall_score: report.overall_score,
          rubric_scores: report.rubric_scores,
          feedback: report.feedback,
          strengths: report.strengths,
          improvement_areas: report.improvement_areas,
          recommendations: report.recommendations,
        } : null,
      };
    }),
    data_note: "Scores are practice indicators from saved assessment reports, not hiring decisions. Only records visible to the signed-in student are included.",
  };
}

export async function getPlacementSnapshot(context: CopilotContext) {
  if (context.role === "student") throw new Error("This tool is not available for student accounts.");
  const { data, error } = await context.supabase.rpc("get_placement_analytics", { p_college_id: context.collegeId });
  if (error) throw new Error("Placement analytics could not be loaded for your authorized scope.");
  const row = Array.isArray(data) ? data[0] : data;
  return {
    scope: context.role === "placement_staff" ? "students and records visible through assigned-batch permissions" : "authorized college scope",
    reporting_period: "The analytics function returns all-time totals, competency and group summaries, plus a rolling 12-month trend.",
    analytics: row ?? null,
    data_note: "Aggregates respect database row-level security. Counts and averages describe records visible to the current user; they may cover assigned batches only for placement staff. Scores are practice indicators, not hiring decisions.",
  };
}

export async function getCompetencyGaps(context: CopilotContext) {
  const snapshot = await getPlacementSnapshot(context);
  const analytics = snapshot.analytics as { competency_scores?: Array<{ interview_type: string; competency: string; assessment_count: number; average_score: number | null }> } | null;
  const items = analytics?.competency_scores ?? [];
  return {
    scope: snapshot.scope,
    lowest_scoring_competencies: [...items]
      .filter((item) => item.average_score !== null)
      .sort((a, b) => Number(a.average_score) - Number(b.average_score))
      .slice(0, 8),
    methodology: "Sorted by average saved rubric score ascending. Each result includes the number of assessment observations. This is a descriptive signal, not a causal diagnosis.",
  };
}

export async function rankStudents(
  context: CopilotContext,
  args: { metric: "latest_report_score" | "average_report_score"; specialization?: string; period_days: number; limit: number },
) {
  if (context.role === "student") throw new Error("Student accounts cannot access cohort rankings.");
  const days = Math.max(1, Math.min(365, Math.trunc(args.period_days || 90)));
  const limit = Math.max(1, Math.min(20, Math.trunc(args.limit || 10)));
  const since = new Date(Date.now() - days * 86400000).toISOString();

  const { data: profiles, error: profilesError } = await context.supabase
    .from("student_profiles")
    .select("id, full_name, specialization, batch_id")
    .eq("college_id", context.collegeId)
    .limit(1000);

  if (profilesError) throw new Error("Student records could not be loaded for your authorized scope.");
  let visibleProfiles = (profiles ?? []) as Array<{ id: string; full_name: string; specialization: string | null; batch_id: string | null }>;
  if (args.specialization) visibleProfiles = visibleProfiles.filter((row) => row.specialization === args.specialization);
  if (!visibleProfiles.length) {
    return { scope: context.role === "placement_staff" ? "assigned batches only" : "college scope", metric: args.metric, period_days: days, eligible_students: 0, ranked_students: [], note: "No visible students match this filter." };
  }

  const studentById = new Map(visibleProfiles.map((student) => [student.id, student]));
  const { data: reports, error: reportsError } = await context.supabase
    .from("assessment_reports")
    .select("id, interview_id, overall_score, created_at, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(student_id, interview_type, status)")
    .eq("college_id", context.collegeId)
    .gte("created_at", since)
    .not("overall_score", "is", null)
    .order("created_at", { ascending: false })
    .limit(2000);

  if (reportsError) throw new Error("Assessment records could not be loaded for your authorized scope.");

  type NestedReport = {
    id: string; interview_id: string; overall_score: number | null; created_at: string;
    interview_sessions: { student_id: string; interview_type: string; status: string } | Array<{ student_id: string; interview_type: string; status: string }>;
  };
  const byStudent = new Map<string, Array<{ score: number; date: string; type: string }>>();
  for (const report of (reports ?? []) as unknown as NestedReport[]) {
    const relation = Array.isArray(report.interview_sessions) ? report.interview_sessions[0] : report.interview_sessions;
    if (!relation || relation.status !== "completed" || !studentById.has(relation.student_id) || report.overall_score === null) continue;
    const list = byStudent.get(relation.student_id) ?? [];
    list.push({ score: Number(report.overall_score), date: report.created_at, type: relation.interview_type });
    byStudent.set(relation.student_id, list);
  }

  const ranked = [...byStudent.entries()].map(([studentId, results]) => {
    const ordered = [...results].sort((a, b) => b.date.localeCompare(a.date));
    const student = studentById.get(studentId)!;
    const score = args.metric === "latest_report_score"
      ? ordered[0].score
      : ordered.reduce((sum, item) => sum + item.score, 0) / ordered.length;
    return {
      name: student.full_name,
      specialization: student.specialization,
      report_count: ordered.length,
      metric_score: Math.round(score * 10) / 10,
      most_recent_report: ordered[0].date,
      interview_types_included: [...new Set(ordered.map((item) => item.type))],
    };
  }).sort((a, b) => b.metric_score - a.metric_score || a.name.localeCompare(b.name));

  return {
    scope: context.role === "placement_staff" ? "students and reports visible through assigned-batch permissions" : "authorized college scope",
    metric: args.metric === "latest_report_score" ? "latest saved assessment report score per student" : "average of all saved assessment report scores per student",
    period_days: days,
    eligible_students: ranked.length,
    ranked_students: ranked.slice(0, limit).map((row, index) => ({ rank: index + 1, ...row })),
    note: "Students with no saved assessment in the selected period are excluded, not assigned zero. Ties are ordered by name. This is a practice-score ranking only, not a hiring recommendation. The dataset includes only records visible under the current user's RLS permissions.",
  };
}
