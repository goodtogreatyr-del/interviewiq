import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { recordingsFor } from "@/lib/interviews/recordings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Please sign in to view your reports." }, { status: 401 });
  }

  const { data: memberships, error: membershipError } = await supabase
    .from("college_memberships")
    .select("college_id")
    .eq("user_id", user.id)
    .eq("role", "student")
    .limit(2);

  if (membershipError || !memberships || memberships.length !== 1) {
    return NextResponse.json({ error: "Exactly one active student membership is required." }, { status: 403 });
  }

  const collegeId = memberships[0].college_id;
  const { data: profile, error: profileError } = await supabase
    .from("student_profiles")
    .select("id")
    .eq("user_id", user.id)
    .eq("college_id", collegeId)
    .maybeSingle();

  if (profileError || !profile) {
    return NextResponse.json({ error: "Your student profile could not be found." }, { status: 403 });
  }

  // RLS and explicit student/college filters keep this list limited to the signed-in student's sessions.
  const [{ data: reports, error: reportsError }, { data: sessions, error: sessionsError }] = await Promise.all([
    supabase
      .from("assessment_reports")
      .select("id, interview_id, overall_score, rubric_scores, presence_scores, presence_overall, feedback, strengths, improvement_areas, evidence, recommendations, assessment_version, created_at, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(media_mode, interview_type, interview_context)")
      .eq("college_id", collegeId)
      .eq("interview_sessions.interview_type", "DOMAIN")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("interview_sessions")
      .select("id, interview_context, started_at, completed_at")
      .eq("college_id", collegeId)
      .eq("student_id", profile.id)
      .eq("interview_type", "DOMAIN")
      .eq("status", "completed")
      .is("dismissed_at", null)
      .order("completed_at", { ascending: false })
      .limit(50),
  ]);

  if (reportsError) {
    console.error("Student Domain report history query failed:", reportsError);
    return NextResponse.json({ error: "Your saved domain reports could not be loaded. Please try again." }, { status: 500 });
  }

  if (sessionsError) {
    console.error("Student completed Domain sessions query failed:", sessionsError);
    return NextResponse.json({ error: "Your completed domain interviews could not be loaded. Please try again." }, { status: 500 });
  }

  const reportedInterviewIds = new Set((reports ?? []).map((report) => report.interview_id));
  const pendingSessions = (sessions ?? [])
    .filter((session) => !reportedInterviewIds.has(session.id))
    .map((session) => ({
      id: session.id,
      interview_context: session.interview_context,
      started_at: session.started_at,
      completed_at: session.completed_at,
    }));

  const recordings = await recordingsFor(supabase, (reports ?? []).map((r) => r.interview_id as string));
  const withVideo = (reports ?? []).map((r) => ({ ...r, recording: recordings.get(r.interview_id) ?? null }));

  return NextResponse.json({ reports: withVideo, pendingSessions }, {
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}
