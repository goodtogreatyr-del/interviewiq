import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildGrowth, type ReportInput, type Track } from "@/lib/growth";
import { domainName } from "@/lib/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Session = { interview_type: string; student_id: string; interview_context: Parameters<typeof domainName>[0] };
type Row = {
  id: string;
  created_at: string;
  overall_score: number | null;
  rubric_scores: Record<string, unknown> | null;
  presence_scores: Record<string, unknown> | null;
  recommendations: unknown;
  interview_sessions: Session | Session[] | null;
};

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Please sign in to view your growth." }, { status: 401 });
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

  // Explicit student/college filters plus RLS keep this limited to the signed-in student's own reports.
  const { data, error } = await supabase
    .from("assessment_reports")
    .select("id, created_at, overall_score, rubric_scores, presence_scores, recommendations, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(interview_type, student_id, interview_context)")
    .eq("college_id", collegeId)
    .eq("interview_sessions.student_id", profile.id)
    .order("created_at", { ascending: true })
    .limit(200);

  if (error) {
    console.error("Student growth query failed:", error);
    return NextResponse.json({ error: "Your growth summary could not be loaded. Please try again." }, { status: 500 });
  }

  const reports: Array<ReportInput & { domain: string }> = ((data ?? []) as unknown as Row[]).flatMap((row) => {
    const session = Array.isArray(row.interview_sessions) ? row.interview_sessions[0] : row.interview_sessions;
    if (!session || (session.interview_type !== "HR" && session.interview_type !== "DOMAIN")) return [];
    return [{
      id: row.id,
      created_at: row.created_at,
      track: session.interview_type as Track,
      overall_score: row.overall_score,
      rubric_scores: row.rubric_scores,
      presence_scores: row.presence_scores,
      recommendations: row.recommendations,
      domain: session.interview_type === "DOMAIN" ? domainName(session.interview_context) ?? "Domain" : "",
    }];
  });

  // HR and Domain interviews are marked differently, and each domain asks different questions, so growth is shown
  // per kind: HR, all domains together, then each domain on its own.
  const hr = reports.filter((r) => r.track === "HR");
  const dom = reports.filter((r) => r.track === "DOMAIN");
  const names = [...new Set(dom.map((r) => r.domain))].sort();
  const views = [
    ...(hr.length ? [{ id: "HR", label: "HR", growth: buildGrowth(hr) }] : []),
    ...(dom.length ? [{ id: "DOMAIN", label: names.length > 1 ? "All domains" : `Domain: ${names[0]}`, growth: buildGrowth(dom) }] : []),
    ...(names.length > 1 ? names.map((n) => ({ id: `d:${n}`, label: n, growth: buildGrowth(dom.filter((r) => r.domain === n)) })) : []),
  ];
  return NextResponse.json({ growth: buildGrowth(reports), views });
}
