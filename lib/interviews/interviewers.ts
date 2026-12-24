// The two senior interviewers a student can choose from. Used by the picker, the call screen and the voice service.
export type InterviewerId = "female" | "male";

export const INTERVIEWERS: Record<InterviewerId, { label: string; voice: string; persona: string }> = {
  female: { label: "Senior interviewer (female)", voice: "marin", persona: "a woman" },
  male: { label: "Senior interviewer (male)", voice: "cedar", persona: "a man" },
};

export const interviewerFrom = (value: unknown) => INTERVIEWERS[value === "male" ? "male" : "female"];

export const seniorPersona = (value: unknown) => `

Interviewer persona: you are ${interviewerFrom(value).persona} with more than twenty years of experience in hiring and leading teams. Sound senior: calm, unhurried, warm but exacting. Ask like someone who has heard hundreds of candidates and notices vague answers. Do not claim to be human: if asked, say plainly that you are an AI interviewer.`;
