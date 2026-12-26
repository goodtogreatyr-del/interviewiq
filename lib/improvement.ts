import type { SupabaseClient } from "@supabase/supabase-js";
import { contextLabel, skillLabels, WEAK_BELOW, type CollegeReport, type Track } from "@/lib/growth";
import { PRESENCE_LABELS } from "@/lib/interviews/presence";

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
  const batchesResult = await supabase.from("college_batches").select("id, name").eq("college_id", collegeId);
  const rows: Row[] = [];
  let reportsError: unknown = null;
  // the database returns at most 1,000 rows a time
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await supabase
      .from("assessment_reports")
      .select("created_at, overall_score, rubric_scores, presence_scores, presence_overall, improvement_areas, recommendations, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(interview_type, student_id, interview_context, student_profiles!interview_sessions_student_college_fkey!inner(batch_id, section))")
      .eq("college_id", collegeId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + 999);
    if (error) { reportsError = error; break; }
    rows.push(...((data ?? []) as unknown as Row[]));
    if ((data ?? []).length < 1000) break;
  }
  if (batchesResult.error || reportsError) {
    return { error: { batches: batchesResult.error, reports: reportsError }, reports: [] as CollegeReport[] };
  }
  const batchNames = new Map((batchesResult.data ?? []).map((b) => [b.id as string, b.name as string]));
  const reports: CollegeReport[] = rows.flatMap((row) => {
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
    by === "domain" ? r.domain : by === "industry" ? r.industry : by === "batch" ? r.batch : by === "section" ? `Section ${r.section || "Not set"}` : "All students";
}

export function fingerprintOf(rows: CollegeReport[]): string {
  const newest = rows.reduce((m, r) => (r.created_at > m ? r.created_at : m), "");
  return `${rows.length}|${newest}`;
}

// ---- who is weak in which skill: the names behind each percentage ----
// Same rules as the heatmap and the action plan: the latest report per student within a group, weak below 60.
export type WeakStudent = { studentId: string; score: number; date: string };
export type SkillWeak = { key: string; label: string; scored: number; weak: WeakStudent[] };

export function weakByGroup(reports: CollegeReport[], track: Track, by: string): Map<string, SkillWeak[]> {
  const labels: Record<string, string> = { ...skillLabels(track) };
  for (const [k, l] of Object.entries(PRESENCE_LABELS)) labels[`presence:${k}`] = `${l} (on camera)`;
  const groupOf = groupOfFor(by);
  const latest = new Map<string, CollegeReport>();
  for (const r of reports) {
    if (r.track !== track) continue;
    const k = `${r.studentId}|${groupOf(r)}`;
    const prev = latest.get(k);
    if (!prev || prev.created_at < r.created_at) latest.set(k, r);
  }
  const rowsBy = new Map<string, CollegeReport[]>();
  for (const r of latest.values()) rowsBy.set(groupOf(r), [...(rowsBy.get(groupOf(r)) ?? []), r]);
  const score = (r: CollegeReport, key: string) => {
    const v = key.startsWith("presence:") ? r.presence_scores?.[key.slice(9)] : r.rubric_scores?.[key];
    return typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null;
  };
  const out = new Map<string, SkillWeak[]>();
  for (const [group, rows] of rowsBy) {
    out.set(group, Object.entries(labels).map(([key, label]) => {
      const scored = rows.map((r) => ({ r, v: score(r, key) })).filter((x): x is { r: CollegeReport; v: number } => x.v !== null);
      const weak = scored.filter((x) => x.v < WEAK_BELOW).map((x) => ({ studentId: x.r.studentId, score: x.v, date: x.r.created_at })).sort((a, b) => a.score - b.score);
      return { key, label, scored: scored.length, weak };
    }).filter((s) => s.scored > 0));
  }
  return out;
}

export type StudentInfo = { name: string; email: string; batch: string; section: string };
// Names for the lists. Row-level security decides whom a staff member may see.
export async function loadStudentInfo(supabase: SupabaseClient, collegeId: string): Promise<Map<string, StudentInfo>> {
  const { data: batches } = await supabase.from("college_batches").select("id, name").eq("college_id", collegeId);
  const batchNames = new Map((batches ?? []).map((b) => [b.id as string, b.name as string]));
  const out = new Map<string, StudentInfo>();
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await supabase.from("student_profiles").select("id, full_name, email, section, batch_id").eq("college_id", collegeId).order("id").range(from, from + 999);
    if (error) break;
    for (const s of data ?? []) out.set(s.id as string, { name: String(s.full_name ?? ""), email: String(s.email ?? ""), batch: s.batch_id ? batchNames.get(s.batch_id as string) ?? "" : "No batch", section: String(s.section ?? "") });
    if ((data ?? []).length < 1000) break;
  }
  return out;
}
