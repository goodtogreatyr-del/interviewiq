import type { SupabaseClient } from "@supabase/supabase-js";
import { RECORDING_FIELDS, type RecordingInfo } from "./modes";

// Row-level security limits this to the student's own videos, or to the placement team's own college.
export async function recordingsFor(supabase: SupabaseClient, interviewIds: string[]): Promise<Map<string, RecordingInfo>> {
  if (!interviewIds.length) return new Map();
  const { data } = await supabase.from("interview_recordings").select(RECORDING_FIELDS).in("interview_id", interviewIds);
  return new Map(((data ?? []) as RecordingInfo[]).map((r) => [r.interview_id, r]));
}
