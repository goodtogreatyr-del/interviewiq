// What each score means, in plain words, for a student who has not seen the term before.
// Shown when the mouse is on the skill's name (or it is tapped or focused).
const HELP: Record<string, string> = {
  // HR interview
  answer_relevance: "Did you answer the exact question that was asked, without drifting to something else?",
  communication_clarity: "How clearly you speak: simple words, full sentences, one idea at a time, no rambling.",
  structured_thinking: "Whether your answer has an order: your point first, then reasons or steps, then a short close (for example the STAR method).",
  examples_and_evidence: "Whether you prove what you say with a real example from your internship, project or college, ideally with a number.",
  self_awareness_and_growth: "How honestly you know your strengths and weaknesses, and what you are doing to get better.",
  interpersonal_and_teamwork: "How you work with others: sharing work, handling disagreements calmly and helping the team succeed.",
  leadership_and_problem_solving: "Taking charge when something goes wrong: owning the problem, deciding the next steps and getting it done.",
  career_motivation: "Why you want this role and company, and how it fits your goals. It shows whether you did your homework.",
  // Domain interview
  conceptual_knowledge: "How well you know the basic ideas and terms of your subject, for example the 4Ps, working capital or the sales funnel.",
  business_application: "Using those ideas on a real business situation, not just giving the textbook definition.",
  analytical_reasoning: "Working with numbers and logic: reading data, comparing options and reaching a sensible conclusion.",
  problem_solving: "Breaking a business problem into parts and suggesting practical, step-by-step solutions.",
  industry_awareness: "Knowing what is happening in the industry: the main companies, trends, recent news and rules.",
  commercial_judgment: "Thinking about money and impact: cost, revenue, profit, risk and what the business gains in the end.",
  ethical_business_judgment: "Choosing the right thing when profit and fairness clash: honesty with customers, following rules, protecting data.",
  // On camera
  camera_engagement: "How often you look into the camera lens. To the interviewer, that feels like eye contact.",
  posture_and_steadiness: "Sitting straight and still, without slouching, swaying or fidgeting.",
  expression_and_energy: "A friendly face and lively energy: smiling at the right moments and looking interested.",
  framing_and_lighting: "Your face is in the centre, fully visible and well lit, with the camera at eye level.",
  distraction_free_setting: "A clean, quiet background: no people walking by, no noise, no clutter.",
  // How it sounded (Deep & Intense)
  pace_and_pauses: "Speaking at a comfortable speed with short pauses, neither rushed nor too slow.",
  filler_word_control: "How rarely you use fillers like “um”, “uh”, “like”, “basically” or “actually”.",
  energy_in_voice: "A voice that sounds confident and interested, not flat or tired.",
  composure_under_questions: "Staying calm and steady when a question is hard or unexpected.",
  words_and_body_match: "Your face and body show the same thing as your words, for example smiling when you say you enjoyed something.",
  // Through the interview
  phase_start: "Your on-camera score in the first third of the interview.",
  phase_middle: "Your on-camera score in the middle third of the interview.",
  phase_end: "Your on-camera score in the last third of the interview. A drop here often means tiredness or nerves.",
};

// Accepts plain keys and growth ids such as "HR:answer_relevance" or "presence:camera_engagement".
export function kpiHelp(key: string): string | null {
  return HELP[key.replace(/^(HR|DOMAIN|presence):/, "")] ?? null;
}
