import type { SupabaseClient } from "@supabase/supabase-js";

export type ErrorRow = { id: string; source: string; area: string; message: string; detail: string | null; created_at: string };
export type Snapshot = {
  collegeName: string;
  dbOk: boolean;
  openaiOk: boolean;
  apifyOk: boolean;
  errors: ErrorRow[];
  summary: { last_hour: number; last_day: number; last_week: number; newest: string | null };
  stuck: number;
  interviews24h: number;
  hrLimit: number | null;
  domainLimit: number | null;
};

// One read of everything the health panel shows, so the workspace page and the Job Search setup page
// show exactly the same picture.
export async function getHealthSnapshot(supabase: SupabaseClient, collegeId: string): Promise<Snapshot> {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [college, summaryResult, errorsResult, stuckResult, started24h] = await Promise.all([
    supabase.from("colleges").select("name, hr_interview_limit, domain_interview_limit").eq("id", collegeId).maybeSingle(),
    supabase.rpc("get_error_summary"),
    supabase.from("app_errors").select("id, source, area, message, detail, created_at").order("created_at", { ascending: false }).limit(40),
    supabase.from("interview_sessions").select("id", { count: "exact", head: true }).eq("college_id", collegeId).eq("status", "in_progress").lt("started_at", since),
    supabase.from("interview_sessions").select("id", { count: "exact", head: true }).eq("college_id", collegeId).gte("created_at", since),
  ]);

  return {
    collegeName: college.data?.name ?? "College workspace",
    dbOk: !errorsResult.error && !college.error,
    openaiOk: Boolean(process.env.OPENAI_API_KEY),
    apifyOk: Boolean(process.env.APIFY_TOKEN),
    errors: (errorsResult.data ?? []) as ErrorRow[],
    summary: (summaryResult.data ?? { last_hour: 0, last_day: 0, last_week: 0, newest: null }) as Snapshot["summary"],
    stuck: stuckResult.count ?? 0,
    interviews24h: started24h.count ?? 0,
    hrLimit: college.data?.hr_interview_limit ?? null,
    domainLimit: college.data?.domain_interview_limit ?? null,
  };
}
