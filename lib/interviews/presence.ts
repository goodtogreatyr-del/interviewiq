// Presence scoring from a handful of still frames taken during a video interview.
// Deliberate limits: we judge only what a candidate can control and change before a real interview.
// Appearance, attractiveness, skin, body, clothing brand, gender, age, ethnicity and disability are never scored.

export const PRESENCE_DIMENSIONS = [
  "camera_engagement",
  "posture_and_steadiness",
  "expression_and_energy",
  "framing_and_lighting",
  "distraction_free_setting",
] as const;

export const PRESENCE_LABELS: Record<string, string> = {
  camera_engagement: "Eye contact with the camera",
  posture_and_steadiness: "Posture and steadiness",
  expression_and_energy: "Facial expression and energy",
  framing_and_lighting: "Framing and lighting",
  distraction_free_setting: "Distraction-free background",
};

export const presenceSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    presence_scores: {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(PRESENCE_DIMENSIONS.map((d) => [d, { type: "integer", minimum: 0, maximum: 100 }])),
      required: [...PRESENCE_DIMENSIONS],
    },
    observations: { type: "array", items: { type: "string" } },
    improvements: { type: "array", items: { type: "string" } },
  },
  required: ["presence_scores", "observations", "improvements"],
};

export const presenceInstructions = (mode: "frames" | "full") => `You are INTERVIEWIQ's on-camera presence coach for MBA practice interviews.
${mode === "full"
  ? "You are shown frames spread evenly across the whole interview, a few seconds apart. Judge the pattern over time: whether the candidate held eye contact and posture throughout or faded, and whether anything changed mid-interview. Say so in the observations when you see a clear change from start to end."
  : "You are shown a few still frames taken at wide intervals during one practice interview."}
You are not shown the video, and no video exists.

Score only these five, 0-100 each, and only from what the frames actually show:
1. camera_engagement - is the candidate looking towards the camera or lens rather than away or down, across the frames.
2. posture_and_steadiness - upright, settled posture and a steady position in the frame.
3. expression_and_energy - an awake, engaged face rather than flat or distracted; a natural expression scores well.
4. framing_and_lighting - head and shoulders well placed in the frame, face lit well enough to be seen clearly.
5. distraction_free_setting - a background free of movement, other people and clutter.

Hard rules:
- Never judge physical appearance, attractiveness, skin tone, body size, hair, clothing brand, gender, age, ethnicity, or anything suggesting a disability. If a frame tempts you towards that, ignore it.
- A student may be on a phone, in a hostel room or on a shared desk. Score the setup factors gently and give a practical tip instead of a low score for something they may not control.
- You see still frames only. A single bad frame proves nothing; judge the pattern across frames. Where the frames do not show enough, score near 60 and say so plainly.
- 50 means mixed, 70 means clearly fine for an interview, 85+ needs to be good in almost every frame.
- observations: at most 3 short factual sentences about what the frames show.
- improvements: at most 3 short practical actions, such as raising the laptop, facing a window, or looking at the lens when answering.
- This is practice feedback, never a hiring judgement about the person.`;;

export const presenceOverall = (scores: Record<string, number>) => {
  const values = PRESENCE_DIMENSIONS.map((d) => Number(scores[d] ?? 0));
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
};
