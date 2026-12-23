import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAppError } from "@/lib/errors";
import { presenceInstructions, presenceOverall, presenceSchema } from "@/lib/interviews/presence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Still frames arrive here once, are sent to the assessor, and are never written to disk or to the database.
// Only the five presence scores and the short notes are saved against the report.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  let body: { reportId?: string; frames?: string[]; mode?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const reportId = String(body.reportId ?? "");
  const frames = (body.frames ?? []).filter((f) => typeof f === "string" && f.startsWith("data:image/jpeg;base64,")).slice(0, 45);
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) return NextResponse.json({ error: "A valid report id is required." }, { status: 400 });
  if (frames.length < 2) return NextResponse.json({ error: "Not enough camera frames were captured for a presence review." }, { status: 422 });
  const mode: "frames" | "full" = body.mode === "full" ? "full" : "frames";
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "The assessment service is not configured." }, { status: 503 });

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4.1",
        instructions: presenceInstructions(mode),
        input: [{
          role: "user",
          content: [
            { type: "input_text", text: mode === "full" ? `These ${frames.length} still frames are spread evenly across one whole practice interview, a few seconds apart, in order from start to end. Score the candidate's on-camera presence and note how it held up over time.` : `These ${frames.length} still frames were taken at wide intervals during one practice interview. Score the candidate's on-camera presence.` },
            ...frames.map((f) => ({ type: "input_image", image_url: f, detail: "low" })),
          ],
        }],
        text: { format: { type: "json_schema", name: "interviewiq_presence", strict: true, schema: presenceSchema } },
        max_output_tokens: mode === "full" ? 1100 : 900,
      }),
      cache: "no-store",
    });

    const result = await response.json();
    if (!response.ok) {
      await logAppError(supabase, "presence", `Model error ${response.status}`, JSON.stringify(result).slice(0, 800));
      return NextResponse.json({ error: "The presence review could not be generated." }, { status: 502 });
    }
    const text = result.output?.flatMap((item: { content?: Array<{ type?: string; text?: string }> }) => item.content ?? [])
      .find((item: { type?: string }) => item.type === "output_text")?.text;
    if (!text) return NextResponse.json({ error: "The presence review came back empty." }, { status: 502 });

    const parsed = JSON.parse(text) as { presence_scores: Record<string, number>; observations: string[]; improvements: string[] };
    const overall = presenceOverall(parsed.presence_scores);
    const payload = { ...parsed.presence_scores, _observations: parsed.observations?.slice(0, 3) ?? [], _improvements: parsed.improvements?.slice(0, 3) ?? [], _frames: frames.length, _mode: mode };

    const { error } = await supabase.rpc("attach_presence_scores", { p_report_id: reportId, p_scores: payload, p_overall: overall });
    if (error) {
      await logAppError(supabase, "presence", "Could not save presence scores", error.message);
      return NextResponse.json({ error: "The presence review could not be saved." }, { status: 500 });
    }
    return NextResponse.json({ presence: payload, overall });
  } catch (error) {
    await logAppError(supabase, "presence", error);
    return NextResponse.json({ error: "The presence review could not be completed." }, { status: 502 });
  }
}
