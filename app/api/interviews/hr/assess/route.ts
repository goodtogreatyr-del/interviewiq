import { NextResponse } from "next/server";
import { logAppError } from "@/lib/errors";
import { MIN_ANSWERS } from "@/lib/interviews/last-answer";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const assessmentSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    overall_score: { type: "integer", minimum: 0, maximum: 100 },
    rubric_scores: {
      type: "object",
      additionalProperties: false,
      properties: {
        answer_relevance: { type: "integer", minimum: 0, maximum: 100 },
        communication_clarity: { type: "integer", minimum: 0, maximum: 100 },
        structured_thinking: { type: "integer", minimum: 0, maximum: 100 },
        examples_and_evidence: { type: "integer", minimum: 0, maximum: 100 },
        self_awareness_and_growth: { type: "integer", minimum: 0, maximum: 100 },
        interpersonal_and_teamwork: { type: "integer", minimum: 0, maximum: 100 },
        leadership_and_problem_solving: { type: "integer", minimum: 0, maximum: 100 },
        career_motivation: { type: "integer", minimum: 0, maximum: 100 }
      },
      required: [
        "answer_relevance", "communication_clarity", "structured_thinking",
        "examples_and_evidence", "self_awareness_and_growth",
        "interpersonal_and_teamwork", "leadership_and_problem_solving", "career_motivation"
      ]
    },
    feedback: { type: "string" },
    strengths: { type: "array", items: { type: "string" } },
    improvement_areas: { type: "array", items: { type: "string" } },
    evidence: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          competency: { type: "string" },
          speaker: { type: "string", enum: ["You"] },
          quote: { type: "string" },
          interpretation: { type: "string" }
        },
        required: ["competency", "speaker", "quote", "interpretation"]
      }
    },
    recommendations: { type: "array", items: { type: "string" } }
  },
  required: [
    "overall_score", "rubric_scores", "feedback", "strengths",
    "improvement_areas", "evidence", "recommendations"
  ]
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Please sign in to generate your assessment." }, { status: 401 });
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

  let body: { interviewId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (!body.interviewId || !/^[0-9a-f-]{36}$/i.test(body.interviewId)) {
    return NextResponse.json({ error: "A valid interview ID is required." }, { status: 400 });
  }

  const { data: interview, error: interviewError } = await supabase
    .from("interview_sessions")
    .select("id, college_id, interview_type, status, transcript")
    .eq("id", body.interviewId)
    .eq("college_id", membership.college_id)
    .eq("interview_type", "HR")
    .eq("status", "completed")
    .maybeSingle();

  if (interviewError || !interview) {
    return NextResponse.json({ error: "Completed HR interview not found or access is not permitted." }, { status: 404 });
  }

  const transcript = Array.isArray(interview.transcript) ? interview.transcript : [];
  const candidateAnswers = transcript.filter((entry: { speaker?: string; text?: string }) =>
    entry.speaker === "You" && typeof entry.text === "string" && entry.text.trim().length > 0
  );

  if (candidateAnswers.length < MIN_ANSWERS) {
    return NextResponse.json({ error: "A report needs at least 3 recorded answers. Start another interview and answer at least 3 questions." }, { status: 422 });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "The assessment service is not configured on the server." }, { status: 503 });
  }

  const evaluationInstructions = `You are INTERVIEWIQ's structured MBA HR practice-interview assessor.
Evaluate only the candidate's spoken answer content in the supplied transcript. The transcript may contain transcription errors; do not over-interpret uncertain wording. Use a developmental, evidence-based rubric. Do not infer personality, intelligence, employability, or future job performance. Do not score accent, pronunciation, fluency as a proxy for competence, voice characteristics, gender, age, disability, ethnicity, socioeconomic status, educational institution, or personal background. Assess communication clarity only from whether the ideas are understandable and organized, not accent or speech style. Missing evidence is "not demonstrated in this interview", not proof of inability.
Use the eight rubric dimensions, each scored 0-100. Score conservatively and consistently; 50 means mixed/partial evidence, 70 means clear competent evidence, 85+ requires repeated strong evidence. Overall score must be the simple arithmetic mean of the eight rubric scores rounded to the nearest integer. Cite only exact short excerpts from candidate turns in evidence; never invent quotes. If a dimension has little evidence, reflect that in its score and explain the limitation. Feedback must be constructive and specific. Return concise strengths, improvement areas and practical recommendations. This is practice feedback, not a hiring recommendation or employment decision.`;

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-4.1",
        instructions: evaluationInstructions,
        input: JSON.stringify({ transcript }),
        text: {
          format: {
            type: "json_schema",
            name: "interviewiq_hr_assessment",
            strict: true,
            schema: assessmentSchema
          }
        },
        max_output_tokens: 3000
      }),
      cache: "no-store"
    });

    const result = await response.json();
    if (!response.ok) {
      await logAppError(supabase, "hr-assess", `Model error ${response.status}`, JSON.stringify(result).slice(0, 1000));
      return NextResponse.json({ error: "The assessment could not be generated right now. Please try again later." }, { status: 502 });
    }

    const outputText = result.output
      ?.flatMap((item: { content?: Array<{ type?: string; text?: string }> }) => item.content ?? [])
      .find((item: { type?: string }) => item.type === "output_text")?.text;

    if (!outputText) {
      return NextResponse.json({ error: "The assessment service returned an empty result. Please try again." }, { status: 502 });
    }

    const assessment = JSON.parse(outputText);
    const scoreValues = Object.values(assessment.rubric_scores) as number[];
    if (
      scoreValues.length !== 8 ||
      scoreValues.some((score) => !Number.isInteger(score) || score < 0 || score > 100)
    ) {
      return NextResponse.json({ error: "The assessment returned invalid competency scores. Please try again." }, { status: 502 });
    }

    // Calculate the overall score on the server so model arithmetic differences
    // cannot reject an otherwise valid evidence-based assessment.
    assessment.overall_score = Math.round(
      scoreValues.reduce((sum, score) => sum + score, 0) / scoreValues.length
    );

    const { data: reportId, error: saveError } = await supabase.rpc("save_hr_assessment_report", {
      p_interview_id: interview.id,
      p_overall_score: assessment.overall_score,
      p_rubric_scores: assessment.rubric_scores,
      p_feedback: assessment.feedback,
      p_strengths: assessment.strengths,
      p_improvement_areas: assessment.improvement_areas,
      p_evidence: assessment.evidence,
      p_recommendations: assessment.recommendations,
      p_assessment_version: "hr-v1"
    });

    if (saveError || !reportId) {
      await logAppError(supabase, "hr-assess", "Report save failed", saveError?.message);
      return NextResponse.json({ error: "The assessment was generated but could not be saved. Please try again." }, { status: 500 });
    }

    return NextResponse.json({ reportId, assessment });
  } catch (error) {
    await logAppError(supabase, "hr-assess", error);
    return NextResponse.json({ error: "The assessment service could not be reached. Please try again." }, { status: 502 });
  }
}
