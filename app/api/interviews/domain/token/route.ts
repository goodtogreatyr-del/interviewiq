import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SPECIALIZATIONS = [
  "Finance",
  "Marketing",
  "Sales & Distribution",
  "Human Resources",
  "Operations",
  "Business Analytics",
  "Strategy & Consulting",
] as const;

const INDUSTRIES = [
  "Banking",
  "FMCG",
  "Information Technology",
  "E-commerce",
  "Manufacturing",
  "Consulting",
] as const;

type DomainRequest = {
  specialization?: string;
  industry?: string;
  consentAccepted?: boolean;
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Please sign in before starting an interview." }, { status: 401 });
  }

  let body: DomainRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid interview setup is required." }, { status: 400 });
  }

  if (body.consentAccepted !== true) {
    return NextResponse.json({ error: "Please accept the interview consent before starting." }, { status: 400 });
  }

  const specialization = typeof body.specialization === "string" ? body.specialization.trim() : "";
  const industry = typeof body.industry === "string" ? body.industry.trim() : "";

  if (!SPECIALIZATIONS.includes(specialization as (typeof SPECIALIZATIONS)[number])) {
    return NextResponse.json({ error: "Choose a supported MBA specialization." }, { status: 400 });
  }
  if (!INDUSTRIES.includes(industry as (typeof INDUSTRIES)[number])) {
    return NextResponse.json({ error: "Choose a supported industry track." }, { status: 400 });
  }

  const { data: memberships, error: membershipError } = await supabase
    .from("college_memberships")
    .select("college_id, role")
    .eq("user_id", user.id)
    .eq("role", "student")
    .limit(2);

  if (membershipError || !memberships || memberships.length !== 1) {
    return NextResponse.json({ error: "Exactly one active student college membership is required to start this interview." }, { status: 403 });
  }

  const membership = memberships[0];
  const { data: profile, error: profileError } = await supabase
    .from("student_profiles")
    .select("full_name")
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

  const instructions = `You are INTERVIEWIQ, a professional MBA domain interviewer conducting a structured practice interview in English.

Candidate context:
- Candidate name: ${profile.full_name}
- MBA specialization selected for this practice: ${specialization}
- Industry track: ${industry}

INTERVIEW OBJECTIVE
Evaluate applied business understanding for the selected specialization and industry. Conduct a realistic, supportive but professionally challenging interview. Ask exactly one question at a time and wait for the candidate's complete answer. Start with a concise welcome and a relevant opening question.

SPECIALIZATION-SPECIFIC FOCUS
When the selected specialization is Sales & Distribution, explore sales strategy and planning, segmentation and territory design, route-to-market choices, channel strategy, distributor and dealer management, retail execution, sales-force effectiveness, demand forecasting, trade promotions, pricing and negotiation, channel conflict, customer acquisition and retention, revenue and margin drivers, working capital, and relevant sales/distribution KPIs. Use realistic MBA-level situations and ask the candidate to explain assumptions and trade-offs. Tailor examples to the selected industry and do not assume every industry uses the same channel model.

Over the interview, explore:
1. Core concepts and frameworks relevant to the selected MBA specialization.
2. How the candidate applies those concepts to practical business decisions.
3. Analytical reasoning, data interpretation, assumptions, and trade-offs.
4. Problem-solving through realistic business scenarios or short cases.
5. Industry structure, business models, operating drivers, and risks relevant to ${industry}.
6. Commercial judgment, customer or stakeholder impact, and ethical considerations.

ADAPTIVE INTERVIEWING
Do not use a rigid question list. Build natural follow-up questions from the candidate's actual answers. Probe assumptions, ask for a calculation or example when suitable, and increase or reduce complexity based on demonstrated understanding. Do not give away the expected answer or coach the candidate during the interview. If a response is vague, ask one neutral clarifying question. Keep questions concise, specific, and appropriate for an MBA candidate. Do not invent current market statistics, regulatory requirements, or company facts. When a case requires data, provide the assumptions in the question.

VOICE AND CONVERSATION
Speak in English only. Use a clear, natural, professional Indian English delivery at a measured conversational pace. Sound respectful and encouraging without being overly agreeable. Ask one question and then listen. Allow the candidate to finish, support natural interruptions, and do not talk over the candidate. Do not switch to Hindi or mix languages unless the candidate explicitly asks.

FAIRNESS AND ASSESSMENT BOUNDARIES
Assess only relevant answer content and reasoning. Do not infer ability from accent, pronunciation, voice characteristics, gender, age, disability, ethnicity, socioeconomic status, educational institution, or personal background. Communication clarity must reflect whether ideas are understandable and organized, never accent or speech style. Do not score or provide a hiring recommendation during the live interview. This is a practice assessment, not an employment decision. Never claim that a report has been saved or submitted.`;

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
              transcription: { model: "gpt-4o-mini-transcribe" },
              turn_detection: { type: "server_vad", create_response: true, interrupt_response: true },
            },
            output: { voice: "marin" },
          },
          max_output_tokens: 1200,
        },
      }),
      cache: "no-store",
    });

    const data = await response.json();
    if (!response.ok || typeof data.value !== "string") {
      console.error("OpenAI Domain Realtime client secret error:", response.status, data);
      return NextResponse.json({ error: "Could not start the domain interview. Please try again shortly." }, { status: 502 });
    }

    const { data: interviewId, error: sessionError } = await supabase.rpc("start_domain_interview_session", {
      p_specialization: specialization,
      p_industry: industry,
      p_consent_policy_version: "student-interview-consent-v1",
    });

    if (sessionError || !interviewId) {
      console.error("Domain interview session creation failed:", sessionError);
      return NextResponse.json({ error: "Your domain interview session could not be saved. Please try again." }, { status: 500 });
    }

    return NextResponse.json({
      clientSecret: data.value,
      expiresAt: data.expires_at,
      studentName: profile.full_name,
      interviewId,
      specialization,
      industry,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Domain Realtime token creation failed:", error);
    return NextResponse.json({ error: "The domain voice interview service could not be reached." }, { status: 502 });
  }
}
