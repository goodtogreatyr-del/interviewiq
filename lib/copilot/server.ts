import { contextLabel } from "@/lib/growth";
import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { canWatch, clock, daysLeft, MODE_LABELS } from "@/lib/interviews/modes";
import type { PresenceData } from "@/lib/interviews/presence";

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
  presence_overall?: number | null;
  presence_scores?: PresenceData | null;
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
    .select("id, full_name, specialization, section, admission_year, batch_id")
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
      .select("id, interview_id, overall_score, rubric_scores, presence_overall, presence_scores, feedback, strengths, improvement_areas, recommendations, created_at")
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
      section: profile.section,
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
          on_camera_score: report.presence_overall ?? null,
          on_camera_analysis: report.presence_scores ?? null,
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
  const [{ data, error }, totalSessions, hrSessions, domainSessions, completedHr, completedDomain] = await Promise.all([
    context.supabase.rpc("get_placement_analytics", { p_college_id: context.collegeId }),
    context.supabase.from("interview_sessions").select("id", { count: "exact", head: true }).eq("college_id", context.collegeId),
    context.supabase.from("interview_sessions").select("id", { count: "exact", head: true }).eq("college_id", context.collegeId).eq("interview_type", "HR"),
    context.supabase.from("interview_sessions").select("id", { count: "exact", head: true }).eq("college_id", context.collegeId).eq("interview_type", "DOMAIN"),
    context.supabase.from("interview_sessions").select("id", { count: "exact", head: true }).eq("college_id", context.collegeId).eq("interview_type", "HR").eq("status", "completed"),
    context.supabase.from("interview_sessions").select("id", { count: "exact", head: true }).eq("college_id", context.collegeId).eq("interview_type", "DOMAIN").eq("status", "completed"),
  ]);
  if (error) throw new Error("Placement analytics could not be loaded for your authorized scope.");
  for (const result of [totalSessions, hrSessions, domainSessions, completedHr, completedDomain]) {
    if (result.error) throw new Error("Interview session counts could not be loaded for your authorized scope.");
  }
  const row = Array.isArray(data) ? data[0] : data;
  const analytics = (row ?? null) as {
    interview_type_scores?: Array<{ interview_type: string; report_count: number; average_score: number | null }>;
  } | null;
  const reportCount = (type: string) => Number(analytics?.interview_type_scores?.find((item) => item.interview_type === type)?.report_count ?? 0);
  const hrCount = hrSessions.count ?? 0;
  const domainCount = domainSessions.count ?? 0;
  const hrReports = reportCount("HR");
  const domainReports = reportCount("DOMAIN");
  const hrCompleted = completedHr.count ?? 0;
  const domainCompleted = completedDomain.count ?? 0;
  return {
    scope: "authorized college scope",
    reporting_period: "All-time totals and track-specific report averages, plus a rolling 12-month trend.",
    session_breakdown: {
      total_sessions: totalSessions.count ?? 0,
      other_or_unclassified_sessions: Math.max(0, (totalSessions.count ?? 0) - hrCount - domainCount),
      by_type: {
        HR: {
          sessions: hrCount,
          completed_sessions: hrCompleted,
          saved_reports: hrReports,
          sessions_without_saved_report: Math.max(0, hrCount - hrReports),
          completed_sessions_awaiting_assessment: Math.max(0, hrCompleted - hrReports),
        },
        DOMAIN: {
          sessions: domainCount,
          completed_sessions: domainCompleted,
          saved_reports: domainReports,
          sessions_without_saved_report: Math.max(0, domainCount - domainReports),
          completed_sessions_awaiting_assessment: Math.max(0, domainCompleted - domainReports),
        },
      },
    },
    analytics: row ?? null,
    data_note: "Aggregates respect database row-level security. Counts and averages describe records visible to the current user; they cover the authorized college scope. HR and Domain have different rubrics, so their averages must remain separate. A session without a saved report is not a scored interview.",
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
  args: { metric: "latest_report_score" | "average_report_score"; interview_type: "HR" | "DOMAIN" | null; specialization?: string; period_days: number; limit: number },
) {
  if (context.role === "student") throw new Error("Student accounts cannot access cohort rankings.");
  const days = Math.max(1, Math.min(365, Math.trunc(args.period_days || 90)));
  const limit = Math.max(1, Math.min(20, Math.trunc(args.limit || 10)));
  const since = new Date(Date.now() - days * 86400000).toISOString();

  const { data: profiles, error: profilesError } = await context.supabase
    .from("student_profiles")
    .select("id, full_name, specialization, section, batch_id")
    .eq("college_id", context.collegeId)
    .limit(1000);

  if (profilesError) throw new Error("Student records could not be loaded for your authorized scope.");
  const visibleProfiles = (profiles ?? []) as Array<{ id: string; full_name: string; specialization: string | null; section: string | null; batch_id: string | null }>;
  const requestedTypes: Array<"HR" | "DOMAIN"> = args.interview_type ? [args.interview_type] : ["HR", "DOMAIN"];
  if (!visibleProfiles.length) {
    return {
      scope: "college scope",
      metric: args.metric,
      period_days: days,
      requested_interview_type: args.interview_type ?? "both tracks, reported separately",
      rankings_by_type: requestedTypes.map((interview_type) => ({
        interview_type, eligible_students: 0, ranking_status: "small_sample_listing_only",
        sample_warning: "No students with a saved assessment match this track and period.",
        ranked_students: [],
      })),
      note: "No pooled cross-track ranking is produced.",
    };
  }

  const studentById = new Map(visibleProfiles.map((student) => [student.id, student]));
  const { data: reports, error: reportsError } = await context.supabase
    .from("assessment_reports")
    .select("id, interview_id, overall_score, created_at, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(student_id, interview_type, status, interview_context)")
    .eq("college_id", context.collegeId)
    .gte("created_at", since)
    .not("overall_score", "is", null)
    .order("created_at", { ascending: false })
    .limit(2000);

  if (reportsError) throw new Error("Assessment records could not be loaded for your authorized scope.");

  type NestedReport = {
    id: string; interview_id: string; overall_score: number | null; created_at: string;
    interview_sessions: { student_id: string; interview_type: string; status: string; interview_context: Record<string, unknown> | null } | Array<{ student_id: string; interview_type: string; status: string; interview_context: Record<string, unknown> | null }>;
  };
  const byStudentAndType = new Map<string, Array<{ score: number; date: string }>>();
  for (const report of (reports ?? []) as unknown as NestedReport[]) {
    const relation = Array.isArray(report.interview_sessions) ? report.interview_sessions[0] : report.interview_sessions;
    if (!relation || relation.status !== "completed" || !studentById.has(relation.student_id) || report.overall_score === null) continue;
    if (relation.interview_type !== "HR" && relation.interview_type !== "DOMAIN") continue;
    if (args.interview_type && relation.interview_type !== args.interview_type) continue;
    if (args.specialization && contextLabel(relation.interview_context, "specialization") !== args.specialization) continue;
    const key = `${relation.student_id}::${relation.interview_type}`;
    const list = byStudentAndType.get(key) ?? [];
    list.push({ score: Number(report.overall_score), date: report.created_at });
    byStudentAndType.set(key, list);
  }

  const rankingsByType = requestedTypes.map((interviewType) => {
    const ranked = [...byStudentAndType.entries()]
      .filter(([key]) => key.endsWith(`::${interviewType}`))
      .map(([key, results]) => {
        const studentId = key.slice(0, key.lastIndexOf("::"));
        const ordered = [...results].sort((a, b) => b.date.localeCompare(a.date));
        const student = studentById.get(studentId)!;
        const score = args.metric === "latest_report_score"
          ? ordered[0].score
          : ordered.reduce((sum, item) => sum + item.score, 0) / ordered.length;
        return {
          name: student.full_name,
          section: student.section,
          report_count: ordered.length,
          metric_score: Math.round(score * 10) / 10,
          most_recent_report: ordered[0].date,
        };
      })
      .sort((a, b) => b.metric_score - a.metric_score || a.name.localeCompare(b.name));
    const smallSample = ranked.length < 5;
    return {
      interview_type: interviewType,
      eligible_students: ranked.length,
      ranking_status: smallSample ? "small_sample_listing_only" : "indicative_practice_score_ordering",
      sample_warning: smallSample
        ? `Only ${ranked.length} student(s) have saved ${interviewType} assessments in this period. List records only; do not identify top performers or infer cohort standing.`
        : "Practice-score ordering within this interview type only; not a hiring recommendation.",
      ranked_students: ranked.slice(0, limit).map((row, index) => ({ rank: index + 1, ...row })),
    };
  });

  return {
    scope: "authorized college scope",
    metric: args.metric === "latest_report_score" ? "latest saved assessment report score within each interview type" : "average saved assessment report score within each interview type",
    period_days: days,
    interview_domain: args.specialization ?? null,
    requested_interview_type: args.interview_type ?? "both tracks, reported separately",
    rankings_by_type: rankingsByType,
    note: "HR and Domain rankings are calculated separately because their rubrics differ. Students with no saved assessment in the selected track and period are excluded, not assigned zero. Ties are ordered by name. Rankings are practice-score ordering only, not hiring recommendations. Only records visible under the current user's RLS permissions are included.",
  };
}
export async function getInterviewActivity(
  context: CopilotContext,
  args: { interview_type?: "HR" | "DOMAIN"; status?: "scheduled" | "in_progress" | "completed" | "cancelled"; specialization?: string; limit: number; period_days: number },
) {
  if (context.role === "student") throw new Error("Use your personal interview history instead.");
  const days = Math.max(1, Math.min(365, Math.trunc(args.period_days || 90)));
  const limit = Math.max(1, Math.min(50, Math.trunc(args.limit || 20)));
  const since = new Date(Date.now() - days * 86400000).toISOString();

  let query = context.supabase
    .from("interview_sessions")
    .select("id, interview_type, status, started_at, completed_at, created_at, interview_context, student_profiles!interview_sessions_student_college_fkey!inner(full_name, specialization, section, batch_id)")
    .eq("college_id", context.collegeId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (args.interview_type) query = query.eq("interview_type", args.interview_type);
  if (args.status) query = query.eq("status", args.status);
  if (args.specialization) query = query.eq("interview_context->>specialization", args.specialization);

  const { data: sessions, error } = await query;
  if (error) throw new Error("Interview activity could not be loaded for your authorized scope.");
  const rows = (sessions ?? []) as unknown as Array<{
    id: string; interview_type: string; status: string; started_at: string | null;
    completed_at: string | null; created_at: string; interview_context: Record<string, unknown> | null;
    student_profiles: { full_name: string; specialization: string | null; section: string | null; batch_id: string | null } | Array<{ full_name: string; specialization: string | null; section: string | null; batch_id: string | null }>;
  }>;
  const ids = rows.map((row) => row.id);
  let reports: Array<{ interview_id: string; overall_score: number | null; created_at: string }> = [];
  if (ids.length) {
    const result = await context.supabase.from("assessment_reports")
      .select("interview_id, overall_score, created_at")
      .eq("college_id", context.collegeId).in("interview_id", ids);
    if (result.error) throw new Error("Assessment status could not be loaded.");
    reports = (result.data ?? []) as typeof reports;
  }
  const reportByInterview = new Map(reports.map((report) => [report.interview_id, report]));
  const { data: batches } = await context.supabase.from("college_batches").select("id, name").eq("college_id", context.collegeId);
  const batchNames = new Map((batches ?? []).map((batch) => [batch.id as string, batch.name as string]));

  return {
    scope: "authorized college scope",
    period_days: days,
    returned_sessions: rows.length,
    sessions: rows.map((row) => {
      const student = Array.isArray(row.student_profiles) ? row.student_profiles[0] : row.student_profiles;
      const report = reportByInterview.get(row.id);
      return {
        student_name: student?.full_name ?? "Student",
        domain: row.interview_type === "DOMAIN" ? contextLabel(row.interview_context, "specialization") : null,
        section: student?.section ?? "Not set",
        batch: student?.batch_id ? batchNames.get(student.batch_id) ?? "Assigned batch" : "Unassigned",
        interview_type: row.interview_type,
        status: row.status,
        created_at: row.created_at,
        completed_at: row.completed_at,
        interview_context: row.interview_context,
        assessment_status: report ? "report_saved" : row.status === "completed" ? "awaiting_assessment" : "not_applicable",
        latest_report_score: report?.overall_score ?? null,
        report_created_at: report?.created_at ?? null,
      };
    }),
    note: "This is a recent activity slice, not a complete export. Records are restricted by existing row-level security. Sessions with no saved report are labeled awaiting_assessment, not scored zero.",
  };
}

export type VideoCard = { id: string; label: string };

// Finds saved interview videos. Row-level security limits a student to their own and the placement team to their college.
export async function findInterviewVideos(context: CopilotContext, filters: { student_name: string | null; interview_type: "HR" | "DOMAIN" | null; limit: number }) {
  let query = context.supabase.from("interview_recordings")
    .select("id, interview_id, duration_seconds, expires_at, deleted_at, created_at, student_profiles!inner(full_name, section), interview_sessions!inner(interview_type, media_mode)")
    .eq("college_id", context.collegeId).order("created_at", { ascending: false }).limit(filters.limit);
  const name = (filters.student_name ?? "").replace(/[%_\\]/g, "").trim();
  if (name && context.role !== "student") query = query.ilike("student_profiles.full_name", `%${name}%`);
  if (filters.interview_type) query = query.eq("interview_sessions.interview_type", filters.interview_type);
  const { data, error } = await query;
  if (error) throw new Error("Saved videos could not be searched.");

  type One<T> = T | T[];
  const one = <T,>(v: One<T>): T => (Array.isArray(v) ? v[0] : v);
  const rows = (data ?? []) as unknown as Array<{ id: string; interview_id: string; duration_seconds: number; expires_at: string; deleted_at: string | null; created_at: string; student_profiles: One<{ full_name: string; section: string | null }>; interview_sessions: One<{ interview_type: string; media_mode: string }> }>;
  const { data: reports } = rows.length
    ? await context.supabase.from("assessment_reports").select("interview_id, overall_score, presence_overall, presence_scores").in("interview_id", rows.map((r) => r.interview_id))
    : { data: [] };
  const byInterview = new Map(((reports ?? []) as Array<{ interview_id: string; overall_score: number | null; presence_overall: number | null; presence_scores: PresenceData | null }>).map((r) => [r.interview_id, r]));

  const cards: VideoCard[] = [];
  const videos = rows.map((r) => {
    const student = one(r.student_profiles);
    const session = one(r.interview_sessions);
    const report = byInterview.get(r.interview_id);
    const type = session.interview_type === "HR" ? "HR" : "Domain";
    const date = new Date(r.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
    const watchable = canWatch(r);
    if (watchable) cards.push({ id: r.id, label: `${context.role === "student" ? "" : `${student.full_name} · `}${type} · ${date} · ${clock(r.duration_seconds)}`.replace(/[\[\]|]/g, " ") });
    return {
      student: student.full_name, section: student.section, interview_type: type, mode: MODE_LABELS[session.media_mode], date,
      available: watchable, days_until_deletion: watchable ? daysLeft(r.expires_at) : 0,
      spoken_answer_score: report?.overall_score ?? null, on_camera_score: report?.presence_overall ?? null,
      summary: report?.presence_scores?._summary ?? null, improvements: report?.presence_scores?._improvements ?? [],
    };
  });
  return { videos, cards, note: "Videos are deleted 15 days after the interview. The analysis stays." };
}
