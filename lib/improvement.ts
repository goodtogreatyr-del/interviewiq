import type { SupabaseClient } from "@supabase/supabase-js";
import { contextLabel, type CollegeReport, type Track } from "@/lib/growth";

type SessionRel = {
  interview_type: string;
  student_id: string;
  interview_context: Record<string, unknown> | null;
  student_profiles: { batch_id: string | null; section: string | null } | { batch_id: string | null; section: string | null }[] | null;
};
type Row = {
  created_at: string;
  overall_score: number | null;
  rubric_scores: Record<string, unknown> | null;
  presence_scores: Record<string, unknown> | null;
  presence_overall: number | null;
  improvement_areas: unknown;
  recommendations: unknown;
  interview_sessions: SessionRel | SessionRel[] | null;
};

function strings(value: unknown, max = 6): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim().slice(0, 240)).slice(0, max);
}

export async function loadCollegeReports(supabase: SupabaseClient, collegeId: string) {
  const [batchesResult, reportsResult] = await Promise.all([
    supabase.from("college_batches").select("id, name").eq("college_id", collegeId),
    supabase
      .from("assessment_reports")
      .select("created_at, overall_score, rubric_scores, presence_scores, presence_overall, improvement_areas, recommendations, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(interview_type, student_id, interview_context, student_profiles!interview_sessions_student_college_fkey!inner(batch_id, section))")
      .eq("college_id", collegeId)
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);
  if (batchesResult.error || reportsResult.error) {
    return { error: { batches: batchesResult.error, reports: reportsResult.error }, reports: [] as CollegeReport[] };
  }
  const batchNames = new Map((batchesResult.data ?? []).map((b) => [b.id as string, b.name as string]));
  const reports: CollegeReport[] = ((reportsResult.data ?? []) as unknown as Row[]).flatMap((row) => {
    const session = Array.isArray(row.interview_sessions) ? row.interview_sessions[0] : row.interview_sessions;
    if (!session || (session.interview_type !== "HR" && session.interview_type !== "DOMAIN")) return [];
    const profile = Array.isArray(session.student_profiles) ? session.student_profiles[0] : session.student_profiles;
    const role = typeof session.interview_context?.target_role === "string" ? (session.interview_context.target_role as string).slice(0, 80) : "";
    return [{
      created_at: row.created_at,
      track: session.interview_type as Track,
      studentId: session.student_id,
      batch: profile?.batch_id ? batchNames.get(profile.batch_id) ?? "Assigned batch" : "No batch assigned",
      section: profile?.section ?? "Not set",
      domain: contextLabel(session.interview_context, "specialization"),
      industry: contextLabel(session.interview_context, "industry"),
      rubric_scores: row.rubric_scores,
      presence_scores: row.presence_scores,
      presence_overall: row.presence_overall,
      overall_score: row.overall_score,
      improvementAreas: strings(row.improvement_areas),
      recommendations: strings(row.recommendations, 4),
      targetRoleText: role,
    }];
  });
  return { error: null, reports };
}

// Same rule as the heatmap: the latest report per student within a group.
export function latestPerStudent(reports: CollegeReport[], track: Track, groupOf: (r: CollegeReport) => string, group: string): CollegeReport[] {
  const latest = new Map<string, CollegeReport>();
  for (const r of reports) {
    if (r.track !== track || groupOf(r) !== group) continue;
    const prev = latest.get(r.studentId);
    if (!prev || prev.created_at < r.created_at) latest.set(r.studentId, r);
  }
  return [...latest.values()];
}

export function groupOfFor(by: string) {
  return (r: CollegeReport) =>
    by === "domain" ? r.domain : by === "industry" ? r.industry : by === "batch" ? r.batch : "All students";
}

export function fingerprintOf(rows: CollegeReport[]): string {
  const newest = rows.reduce((m, r) => (r.created_at > m ? r.created_at : m), "");
  return `${rows.length}|${newest}`;
}
