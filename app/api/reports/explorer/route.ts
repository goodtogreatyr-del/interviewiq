import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { recordingsFor } from "@/lib/interviews/recordings";
import { domainName, targetName, type ReportEntry } from "@/lib/reports";
import type { PresenceData } from "@/lib/interviews/presence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);

// Without ?student the caller gets their own reports. With it, row-level security decides whether the caller
// may see that student: an unknown student and a forbidden one look the same.
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  const wanted = new URL(request.url).searchParams.get("student");
  if (wanted && !UUID.test(wanted)) return NextResponse.json({ error: "Choose a student from the list." }, { status: 400 });
  const lookup = supabase.from("student_profiles").select("id, college_id, full_name, section, specialization");
  const { data: students } = await (wanted ? lookup.eq("id", wanted) : lookup.eq("user_id", user.id)).limit(2);
  if (students?.length !== 1) return NextResponse.json({ error: "This student record is not available to your account." }, { status: 404 });
  const student = students[0];

  const { data: sessions, error } = await supabase.from("interview_sessions")
    .select("id, interview_type, media_mode, interview_context, created_at, started_at, completed_at, transcript")
    .eq("student_id", student.id).eq("college_id", student.college_id).eq("status", "completed")
    .order("created_at", { ascending: false }).limit(60);
  if (error) return NextResponse.json({ error: "The reports could not be loaded. Please try again." }, { status: 500 });

  const ids = (sessions ?? []).map((s) => s.id as string);
  const [{ data: reports, error: reportError }, recordings] = await Promise.all([
    ids.length
      ? supabase.from("assessment_reports").select("interview_id, overall_score, rubric_scores, presence_scores, presence_overall, feedback, strengths, improvement_areas, evidence, recommendations").in("interview_id", ids)
      : Promise.resolve({ data: [], error: null }),
    recordingsFor(supabase, ids),
  ]);
  if (reportError) return NextResponse.json({ error: "The reports could not be loaded. Please try again." }, { status: 500 });
  const byInterview = new Map((reports ?? []).map((r) => [r.interview_id as string, r]));

  const entries: ReportEntry[] = (sessions ?? []).map((s) => {
    const r = byInterview.get(s.id);
    const recording = recordings.get(s.id) ?? null;
    const date = s.started_at ?? s.created_at;
    const measured = s.started_at && s.completed_at ? Math.round((new Date(s.completed_at).getTime() - new Date(s.started_at).getTime()) / 1000) : 0;
    return {
      id: s.id, type: s.interview_type === "HR" ? "HR" : "DOMAIN", mode: s.media_mode ?? "audio",
      domain: domainName(s.interview_context), target: targetName(s.interview_context), date,
      // an interview closed hours later by a cleanup has no meaningful length
      seconds: recording?.duration_seconds || (measured > 0 && measured < 3 * 3600 ? measured : null),
      answers: Array.isArray(s.transcript) ? s.transcript.filter((e: { speaker?: string }) => e.speaker === "You").length : 0,
      hasReport: !!r, overall: r?.overall_score != null ? Math.round(Number(r.overall_score)) : null,
      rubric: (r?.rubric_scores ?? {}) as Record<string, number>, feedback: r?.feedback ?? "",
      strengths: texts(r?.strengths), weaknesses: texts(r?.improvement_areas), recommendations: texts(r?.recommendations),
      evidence: Array.isArray(r?.evidence) ? r.evidence : [],
      presence: (r?.presence_scores ?? null) as PresenceData | null, presenceOverall: r?.presence_overall ?? null, recording,
    };
  });
  return NextResponse.json({ student: { id: student.id, name: student.full_name, section: student.section, domain: student.specialization }, entries }, { headers: { "Cache-Control": "private, no-store" } });
}
