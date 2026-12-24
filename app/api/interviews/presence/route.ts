import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAppError } from "@/lib/errors";
import { clock, type VideoMode } from "@/lib/interviews/modes";
import { outputText, presenceInstructions, presenceSchema, toPresenceData, transcriptForReview } from "@/lib/interviews/presence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

type Session = { media_mode: string; transcript: unknown; started_at: string | null };

// The pictures arrive here once, go to the assessor, and are never written to disk or to the database.
// The mode comes from the interview record, not from the browser, so a student cannot ask for a deeper one.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  let body: { reportId?: string; frames?: Array<{ t?: number; image?: string }> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }

  const reportId = String(body.reportId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) return NextResponse.json({ error: "A valid report id is required." }, { status: 400 });
  const frames = (Array.isArray(body.frames) ? body.frames : [])
    .filter((f) => typeof f?.image === "string" && f.image.startsWith("data:image/jpeg;base64,") && Number.isFinite(f.t))
    .slice(0, 48) as Array<{ t: number; image: string }>;
  if (frames.length < 2) return NextResponse.json({ error: "The interview was too short for a camera review." }, { status: 422 });
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "The assessment service is not configured." }, { status: 503 });

  try {
    const { data: report } = await supabase.from("assessment_reports")
      .select("id, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(media_mode, transcript, started_at)")
      .eq("id", reportId).maybeSingle();
    const related = report?.interview_sessions as unknown as Session | Session[] | undefined;
    const session = Array.isArray(related) ? related[0] : related;
    if (!session || !["frames", "full", "deep"].includes(session.media_mode)) {
      return NextResponse.json({ error: "Video interview report not found." }, { status: 404 });
    }
    // Deep & Intense gets its own full-video review; the pictures give the student a first result meanwhile.
    const mode: VideoMode = session.media_mode === "frames" ? "frames" : "full";

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4.1",
        instructions: presenceInstructions(mode),
        input: [{
          role: "user",
          content: [
            { type: "input_text", text: `Transcript with approximate times:\n${transcriptForReview(session.transcript, session.started_at)}\n\n${frames.length} pictures follow, in time order.` },
            ...frames.flatMap((f) => [
              { type: "input_text", text: `Picture at ${clock(f.t)} (${Math.round(f.t)} seconds)` },
              { type: "input_image", image_url: f.image, detail: "high" },
            ]),
          ],
        }],
        text: { format: { type: "json_schema", name: "interviewiq_presence", strict: true, schema: presenceSchema(mode) } },
        max_output_tokens: 2500,
        store: false,
      }),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      await logAppError(supabase, "presence", `Model error ${response.status}`, JSON.stringify(result).slice(0, 800));
      return NextResponse.json({ error: "The camera review could not be generated." }, { status: 502 });
    }
    const { data, overall } = toPresenceData(outputText(result), mode, { _frames: frames.length });
    const { error } = await supabase.rpc("attach_presence_scores", { p_report_id: reportId, p_scores: data, p_overall: overall });
    if (error) {
      await logAppError(supabase, "presence", "Could not save presence scores", error.message);
      return NextResponse.json({ error: "The camera review could not be saved." }, { status: 500 });
    }
    return NextResponse.json({ presence: data, overall });
  } catch (error) {
    await logAppError(supabase, "presence", error);
    return NextResponse.json({ error: "The camera review could not be completed." }, { status: 502 });
  }
}
