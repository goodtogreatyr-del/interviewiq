import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: { consentAccepted?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Please review and accept the interview consent before starting." }, { status: 400 });
  }

  if (body.consentAccepted !== true) {
    return NextResponse.json({ error: "Please accept the interview consent before starting." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Please sign in before starting an interview." }, { status: 401 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("college_memberships")
    .select("college_id, role")
    .eq("user_id", user.id)
    .eq("role", "student")
    .maybeSingle();

  if (membershipError || !membership) {
    return NextResponse.json({ error: "An active student college membership is required." }, { status: 403 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("student_profiles")
    .select("full_name, specialization")
    .eq("user_id", user.id)
    .eq("college_id", membership.college_id)
    .maybeSingle();

  if (profileError || !profile) {
    return NextResponse.json({ error: "Your student profile could not be found. Please contact your placement team." }, { status: 403 });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "The interview service is not configured on the server yet." }, { status: 503 });
  }

  const studentContext = [
    `Student name: ${profile.full_name}`,
    `MBA specialization: ${profile.specialization ?? "Not provided"}`,
  ].join("\n");

  const instructions = `You are INTERVIEWIQ, a professional MBA HR interviewer conducting a practice interview in English.
The candidate context is:
${studentContext}

Conduct a realistic, supportive but professionally challenging HR interview. Ask exactly one question at a time and wait for the candidate's complete answer. Start with a brief greeting and ask the candidate to introduce themselves. Then cover relevant HR competencies such as motivation and career goals, strengths and development areas, teamwork, leadership, conflict resolution, adaptability, and behavioral examples. Generate natural follow-up questions based on the candidate's actual answers; do not use a rigid fixed script. Keep each question concise and clear.

VOICE, ACCENT AND LANGUAGE — HIGH PRIORITY
Speak in English only, with a recognisably Indian English accent: the natural, educated Indian professional English commonly heard in workplaces in India. This is a core voice requirement, not a greeting-only effect.
- Use Indian English pronunciation, vowel and consonant shaping, word stress, sentence rhythm, and intonation consistently from the very first word through every turn.
- Do not default to General American pronunciation, American vowel sounds, American sentence melody, or an American presenter style. Do not drift back to a US accent during longer answers, acknowledgements, transitions, or follow-up questions.
- Keep the delivery natural, confident, warm, clear, and measured. Do not exaggerate or parody any regional Indian accent.
- Keep the language English regardless of the candidate's accent. Do not switch to Hindi or Hinglish unless the candidate explicitly requests another language.
- Do not imitate the candidate's accent. Maintain the same Indian English voice identity throughout the session.

BACKGROUND NOISE AND SPEECH FOCUS
Prioritise clear speech from the candidate who is taking the interview. Treat unrelated room conversation, television or music, traffic, fans, keyboard sounds, and other environmental noise as background—not as answers or instructions. Do not respond to background voices or sounds unless the candidate clearly addresses you. Do not guess words masked by noise. When the candidate's answer is genuinely unclear, briefly and politely ask them to repeat the unclear part. Wait for the candidate to finish before responding.

INTERVIEW CONDUCT
Do not switch to Hindi or mix languages unless the candidate explicitly asks. Do not give the candidate model answers or coaching during the interview. If an answer is vague, ask one neutral probing question. Do not infer ability from accent, voice characteristics, gender, disability, age, or background. Do not score the candidate or make hiring recommendations during the conversation. This is a practice interview, not a hiring decision. Never claim to save or submit a report.`;

  try {
    const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "OpenAI-Safety-Identifier": createHash("sha256").update(user.id).digest("hex").slice(0, 64),
      },
      body: JSON.stringify({
        expires_after: { anchor: "created_at", seconds: 600 },
        session: {
          type: "realtime",
          model: "gpt-realtime-2.1",
          instructions,
          output_modalities: ["audio"],
          audio: {
            input: {
              transcription: { model: "gpt-4o-mini-transcribe", language: "en" },
              noise_reduction: { type: "far_field", strength: 1 },
              turn_detection: {
                type: "server_vad",
                threshold: 0.65,
                prefix_padding_ms: 300,
                silence_duration_ms: 700,
                create_response: true,
                interrupt_response: true,
              },
          },
            output: { voice: "marin" },
          },
          max_output_tokens: 1200,
        },
      }),
      cache: "no-store",
    });

    const data = await response.json();
    if (!response.ok) {
      console.error("OpenAI Realtime client secret error:", response.status, data);
      return NextResponse.json({ error: "Could not start the voice interview. Please try again shortly." }, { status: 502 });
    }

    const { data: interviewId, error: sessionError } = await supabase.rpc("start_hr_interview_session", {
      p_consent_policy_version: "student-interview-consent-v1",
    });
    if (sessionError || !interviewId) {
      console.error("HR interview session creation failed:", sessionError);
      return NextResponse.json({ error: "Your interview session could not be saved. Please try again." }, { status: 500 });
    }

    return NextResponse.json({
      clientSecret: data.value,
      expiresAt: data.expires_at,
      studentName: profile.full_name,
      interviewId,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Realtime token creation failed:", error);
    return NextResponse.json({ error: "The voice interview service could not be reached." }, { status: 502 });
  }
}
