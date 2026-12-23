import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Please sign in to view your reports." }, { status: 401 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("college_memberships")
    .select("college_id")
    .eq("user_id", user.id)
    .eq("role", "student")
    .maybeSingle();

  if (membershipError || !membership) {
    return NextResponse.json({ error: "An active student membership is required." }, { status: 403 });
  }

  // RLS on assessment_reports limits student reads to reports for their own interviews.
  const { data: reports, error } = await supabase
    .from("assessment_reports")
    .select("id, interview_id, overall_score, rubric_scores, presence_scores, presence_overall, feedback, strengths, improvement_areas, evidence, recommendations, assessment_version, created_at, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(interview_type)")
    .eq("college_id", membership.college_id)
    .eq("interview_sessions.interview_type", "HR")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("Student HR report history query failed:", error);
    return NextResponse.json({ error: "Your saved reports could not be loaded. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ reports: reports ?? [] }, {
    headers: { "Cache-Control": "private, no-store, max-age=0" }
  });
}
