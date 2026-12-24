import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { logAppError } from "@/lib/errors";
import { outputText, presenceInstructions, presenceSchema, toPresenceData, transcriptForReview } from "@/lib/interviews/presence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const API = "https://api.openai.com/v1";
const MODEL = "gpt-6.3-astra"; // the only model that reads a video file directly
const auth = () => ({ Authorization: `Bearer ${process.env.OPENAI_API_KEY}` });

const removeFile = (id: string | null) => (id ? fetch(`${API}/files/${id}`, { method: "DELETE", headers: auth() }).catch(() => null) : null);

// A full-video review takes minutes, longer than one web request may last. So "start" hands the job to OpenAI
// and saves its id, and "check" collects the result. Closing the page loses nothing: the next visit collects it.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const body = await request.json().catch(() => ({})) as { interviewId?: string; action?: string };
  const interviewId = String(body.interviewId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(interviewId)) return NextResponse.json({ error: "A valid interview id is required." }, { status: 400 });
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "The assessment service is not configured." }, { status: 503 });
  return body.action === "start" ? start(supabase, interviewId) : check(supabase, interviewId);
}

async function fail(supabase: SupabaseClient, interviewId: string, shown: string, detail: string, fileId: string | null) {
  await removeFile(fileId);
  await logAppError(supabase, "deep-video", shown, detail.slice(0, 1500));
  await supabase.rpc("update_deep_review", { p_interview: interviewId, p_status: "failed", p_error: shown });
  return NextResponse.json({ status: "failed", error: shown });
}

async function start(supabase: SupabaseClient, interviewId: string) {
  const { data: job, error } = await supabase.rpc("begin_deep_review", { p_interview: interviewId });
  if (error) {
    if (/already (running|complete)/.test(error.message)) return check(supabase, interviewId);
    return NextResponse.json({ status: "refused", error: error.message }, { status: 409 });
  }
  let fileId: string | null = null;
  try {
    const { path, mime, duration } = job as { path: string; mime: string; duration: number };
    const [{ data: file, error: downloadError }, { data: session }] = await Promise.all([
      supabase.storage.from("interview-videos").download(path),
      supabase.from("interview_sessions").select("transcript, started_at").eq("id", interviewId).maybeSingle(),
    ]);
    if (downloadError || !file) return fail(supabase, interviewId, "The saved video could not be opened.", downloadError?.message ?? "no file", null);

    const form = new FormData();
    form.append("purpose", "user_data");
    form.append("expires_after[anchor]", "created_at"); // a safety net: we delete it ourselves when the review ends
    form.append("expires_after[seconds]", "86400");
    form.append("file", new Blob([await file.arrayBuffer()], { type: mime }), mime === "video/mp4" ? "interview.mp4" : "interview.webm");
    const upload = await fetch(`${API}/files`, { method: "POST", headers: auth(), body: form });
    const uploaded = await upload.json();
    if (!upload.ok) return fail(supabase, interviewId, "The video could not be sent for review.", JSON.stringify(uploaded), null);
    fileId = uploaded.id as string;

    const payload = {
      model: MODEL,
      background: true,
      store: false,
      instructions: presenceInstructions("deep"),
      tools: [{ type: "video_read", execution: "server" }],
      input: [{
        role: "user",
        content: [
          { type: "input_video_reference", execution: "server", file_id: fileId },
          { type: "input_text", text: `The recording is about ${duration} seconds long. Review all of it, then return the result.\n\nTranscript with approximate times:\n${transcriptForReview(session?.transcript, session?.started_at ?? null)}` },
        ],
      }],
      text: { format: { type: "json_schema", name: "interviewiq_deep_review", strict: true, schema: presenceSchema("deep") } },
      reasoning: { effort: "low" },
      max_tool_calls: 24,
      max_output_tokens: 12000,
    };
    const response = await fetch(`${API}/responses`, { method: "POST", headers: { ...auth(), "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const created = await response.json();
    if (!response.ok) {
      const noAccess = response.status === 403 || response.status === 404;
      return fail(supabase, interviewId, noAccess ? "The full-video model is not enabled on the college's OpenAI account." : "The full-video review could not be started.", `${response.status} ${JSON.stringify(created)}`, fileId);
    }
    await supabase.rpc("update_deep_review", { p_interview: interviewId, p_status: "running", p_response_id: created.id, p_file_id: fileId });
    return NextResponse.json({ status: "running" });
  } catch (error) {
    return fail(supabase, interviewId, "The full-video review could not be started.", error instanceof Error ? error.message : String(error), fileId);
  }
}

type ReadCall = { type?: string; start_seconds?: number; end_seconds?: number };
// How much of the recording the model really opened, from its own read calls, so the report never overclaims.
function coverage(output: ReadCall[], duration: number): number | undefined {
  const reads = output.filter((o) => o.type === "video_read_call" && Number.isFinite(o.start_seconds) && Number.isFinite(o.end_seconds))
    .map((o) => [Math.max(0, o.start_seconds!), Math.min(duration, o.end_seconds!)]).sort((a, b) => a[0] - b[0]);
  if (!reads.length || duration <= 0) return undefined;
  let seen = 0;
  let edge = 0;
  for (const [from, to] of reads) {
    if (to > edge) { seen += to - Math.max(from, edge); edge = to; }
  }
  return Math.min(100, Math.round((seen / duration) * 100));
}

async function check(supabase: SupabaseClient, interviewId: string) {
  const { data: row } = await supabase.from("interview_recordings")
    .select("deep_status, deep_response_id, deep_file_id, deep_error, deep_started_at, duration_seconds").eq("interview_id", interviewId).maybeSingle();
  if (!row) return NextResponse.json({ error: "Recording not found." }, { status: 404 });

  if (row.deep_status === "done") {
    const { data: report } = await supabase.from("assessment_reports").select("presence_scores, presence_overall").eq("interview_id", interviewId).maybeSingle();
    return NextResponse.json({ status: "done", presence: report?.presence_scores ?? null, overall: report?.presence_overall ?? null });
  }
  if (row.deep_status !== "running") return NextResponse.json({ status: row.deep_status, error: row.deep_error });
  if (!row.deep_response_id) {
    // still uploading, unless the server was restarted halfway
    if (Date.now() - new Date(row.deep_started_at ?? 0).getTime() < 5 * 60_000) return NextResponse.json({ status: "running" });
    return fail(supabase, interviewId, "The full-video review was interrupted. Please start it again.", "no response id after 5 minutes", row.deep_file_id);
  }

  const response = await fetch(`${API}/responses/${row.deep_response_id}`, { headers: auth(), cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status !== 404) return NextResponse.json({ status: "running" }); // a passing hiccup: ask again
    return fail(supabase, interviewId, "The finished review was not collected in time. Please start it again.", JSON.stringify(result), row.deep_file_id);
  }
  if (result.status === "queued" || result.status === "in_progress") return NextResponse.json({ status: "running" });
  if (result.status !== "completed") {
    return fail(supabase, interviewId, "The full-video review did not finish.", JSON.stringify({ status: result.status, error: result.error, incomplete: result.incomplete_details }), row.deep_file_id);
  }
  try {
    const { data, overall } = toPresenceData(outputText(result), "deep", { _coverage: coverage(result.output ?? [], row.duration_seconds) });
    const { error } = await supabase.rpc("update_deep_review", {
      p_interview: interviewId, p_status: "done", p_scores: data, p_overall: overall,
      p_input_tokens: result.usage?.input_tokens ?? null, p_output_tokens: result.usage?.output_tokens ?? null,
    });
    if (error) throw new Error(error.message);
    await removeFile(row.deep_file_id);
    return NextResponse.json({ status: "done", presence: data, overall });
  } catch (error) {
    return fail(supabase, interviewId, "The full-video review came back unreadable.", error instanceof Error ? error.message : String(error), row.deep_file_id);
  }
}
