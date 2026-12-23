import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { RUNBOOK_TEXT } from "@/lib/health/runbook";
import { getHealthSnapshot } from "@/lib/health/server";
import { logAppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Techie Hustle. It answers only from the fix-it guides and the live system state, so it cannot invent
// a solution. The placement team talks to it in plain words instead of memorising runbooks.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });

  const { data: memberships } = await supabase.from("college_memberships").select("college_id, role").eq("user_id", user.id);
  const team = (memberships ?? []).find((m) => ["college_admin", "placement_head", "placement_staff"].includes(m.role as string));
  if (!team) return NextResponse.json({ error: "Only the placement team can use Techie Hustle." }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { question?: string; history?: Array<{ role: string; text: string }> };
  const question = String(body.question ?? "").trim().slice(0, 500);
  if (question.length < 2) return NextResponse.json({ error: "Type your question first." }, { status: 400 });
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ answer: "I cannot answer right now because the OpenAI key is missing on the server. That is itself the problem to fix: add OPENAI_API_KEY in Hostinger and restart the app." });

  try {
    const snap = await getHealthSnapshot(supabase, team.college_id as string);
    const state = [
      `Database reachable: ${snap.dbOk}`,
      `OpenAI key present: ${snap.openaiOk}`,
      `Apify token present: ${snap.apifyOk}`,
      `Errors in the last hour: ${snap.summary.last_hour}, last 24 hours: ${snap.summary.last_day}, last 7 days: ${snap.summary.last_week}`,
      `Interviews started in the last 24 hours: ${snap.interviews24h}`,
      `Interviews stuck over a day: ${snap.stuck}`,
      `Interview limit per student: HR ${snap.hrLimit ?? "none"}, Domain ${snap.domainLimit ?? "none"}`,
      snap.errors.length ? `Newest recorded errors:\n${snap.errors.slice(0, 8).map((e) => `- [${e.area}] ${e.message}`).join("\n")}` : "No errors recorded.",
    ].join("\n");

    const history = (body.history ?? []).slice(-6).map((t) => `${t.role === "you" ? "Team" : "Techie Hustle"}: ${t.text}`).join("\n");

    const instructions = `You are "Techie Hustle", the in-app tech helper for INTERVIEWIQ, a placement-readiness platform used by MBA institutes.
You help the placement team, who are not technical. Be calm, short and practical.

Rules:
- Answer ONLY from the fix-it guides and the live system state below. If the answer is not there, say so plainly and suggest they tell their developer, rather than inventing steps.
- Always check the live state first. If the thing they describe matches a red light or a recorded error, say what you can see before giving steps.
- Give numbered steps they can follow. Name the exact website and the exact button.
- Never ask for, display or accept a password, an API key or any secret. If a step needs a key, tell them to type it themselves in Hostinger.
- Reply in the language of the question: plain English for English, Hinglish for Hinglish. Keep it under 150 words unless they ask for detail.
- Never promise that you fixed something; you can only explain and point at what you can see.

FIX-IT GUIDES
${RUNBOOK_TEXT}

LIVE SYSTEM STATE (read ${new Date().toISOString()})
${state}`;

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4.1",
        instructions,
        input: history ? `Earlier in this chat:\n${history}\n\nNew question: ${question}` : question,
        max_output_tokens: 700,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      await logAppError(supabase, "techie-hustle", `Model error ${response.status}`, JSON.stringify(result).slice(0, 800));
      return NextResponse.json({ answer: "I could not reach the AI service just now. Please try again in a minute." });
    }
    const answer = (result.output_text as string | undefined)
      ?? (result.output?.flatMap?.((o: { content?: Array<{ text?: string }> }) => o.content ?? []).map((c: { text?: string }) => c.text ?? "").join("").trim());
    return NextResponse.json({ answer: answer || "I could not put an answer together. Please rephrase the question." });
  } catch (error) {
    await logAppError(supabase, "techie-hustle", error);
    return NextResponse.json({ answer: "Something went wrong while answering. The error has been recorded on this page." });
  }
}
