// What a student can do this week to lift one skill. Written for PGDM students: small, concrete steps that need only
// a phone, a notebook and the practice interviews in this app. Shown in the pop-up of "Which skills are fixed,
// improving or still weak".

export type SkillTip = { why: string; steps: string[]; drill: string; check: string };

const TIPS: Record<string, SkillTip> = {
  answer_relevance: {
    why: "Interviewers mark you down when an answer drifts away from what was asked, even if the content is good.",
    steps: [
      "Before you answer, repeat the question in one line in your head: \"They want to know ___\".",
      "Give the direct answer in your first sentence, then explain. Example: \"My biggest strength is follow-up. In my internship…\".",
      "Keep each answer to about 60–90 seconds. Stop once the question is answered.",
      "If a question has two parts, say \"Two parts: first… second…\" so you do not forget one.",
    ],
    drill: "Write 10 common HR questions on slips. Pick one, answer aloud on your phone recorder in 60 seconds, then play it back and ask: did my first sentence answer the question?",
    check: "Your first sentence answers the question in at least 8 of 10 recordings.",
  },
  communication_clarity: {
    why: "Clear, simple sentences make you sound confident and easy to follow.",
    steps: [
      "Use short sentences: one idea per sentence. Avoid starting with \"So basically…\".",
      "Replace filler words (um, like, actually) with a one-second pause.",
      "Speak a little slower than normal and finish each sentence before starting the next.",
      "End every answer with a one-line summary: \"So, that is why I…\".",
    ],
    drill: "Read one business news article daily and explain it aloud in 90 seconds, recorded. Count your filler words and try to halve them within a week.",
    check: "Fewer than 3 filler words in a 90-second recording.",
  },
  structured_thinking: {
    why: "A clear structure shows you think in an organised way, which every recruiter looks for.",
    steps: [
      "Learn STAR for experience questions: Situation (1 line), Task (1 line), Action (most of the answer), Result (with a number).",
      "For opinion questions use PREP: Point, Reason, Example, Point again.",
      "Announce your structure: \"I would look at this in three ways…\".",
      "Write the skeleton (4 words per part) of your 5 most likely answers in a notebook.",
    ],
    drill: "Take 5 questions (strength, weakness, failure, teamwork, why this company) and write a STAR or PREP outline for each. Say each one aloud twice.",
    check: "Each answer has a clear beginning, middle and a result or conclusion.",
  },
  examples_and_evidence: {
    why: "Claims like \"I am hardworking\" mean little without a real example and a number.",
    steps: [
      "Build a story bank of 5 real incidents: summer internship, live project, college fest or club, a team problem, an achievement.",
      "Add at least one number to each story: people, sales, days, %, budget.",
      "Use the format: what happened, what YOU did, what changed.",
      "Match each story to 2–3 questions it can answer.",
    ],
    drill: "In a notebook, write your 5 stories in 5 lines each with a number. Narrate each aloud in under 90 seconds.",
    check: "Every main answer in your next interview has one real example with a number.",
  },
  self_awareness_and_growth: {
    why: "Recruiters want people who know their gaps and work on them.",
    steps: [
      "Pick one real weakness that is not essential to the role, and say what you are doing about it.",
      "Prepare one real failure story and what you changed afterwards.",
      "Avoid fake weaknesses like \"I am a perfectionist\".",
      "Ask a friend or faculty for one honest piece of feedback and use it.",
    ],
    drill: "Write: 3 strengths with proof, 1 weakness with your improvement plan, 1 failure with the lesson. Practise saying them calmly.",
    check: "You can talk about a weakness and a failure without sounding defensive.",
  },
  interpersonal_and_teamwork: {
    why: "Almost every job is team work; recruiters check how you handle people.",
    steps: [
      "Prepare one story where you helped a team member and one where you handled a disagreement.",
      "Say \"we\" for the team's work and \"I\" for your own part, clearly.",
      "Show listening: \"I first understood why he disagreed…\".",
      "Give credit to others in your stories.",
    ],
    drill: "Join one group discussion or case round this week (college club or friends). Afterwards write what you did to include others.",
    check: "Your teamwork story shows your exact role and how the conflict ended.",
  },
  leadership_and_problem_solving: {
    why: "Even freshers are expected to take ownership and solve small problems.",
    steps: [
      "Prepare a story where you took charge: a fest, a project deadline, a club event.",
      "Explain the problem, the 2 options you considered, and why you chose one.",
      "Mention the result and what you would do differently.",
      "Volunteer to lead one small task in class or a club this month.",
    ],
    drill: "Take one problem from your college life and explain it aloud in this order: problem, options, decision, result.",
    check: "Your answer shows options and a reason for your decision, not just what happened.",
  },
  career_motivation: {
    why: "Recruiters hire people who know why they want the role and the company.",
    steps: [
      "Write 3 reasons why this role fits you (skills, interest, internship).",
      "Read the company's website and 2 recent news items; note one thing you like.",
      "Prepare a simple 3-year plan: learn, grow, take responsibility.",
      "Link your PGDM specialisation and internship to the role.",
    ],
    drill: "Answer aloud: \"Why this role?\", \"Why our company?\", \"Where do you see yourself in 3 years?\" for 2 target companies.",
    check: "Your answer names something specific about the company, not a general line.",
  },
  conceptual_knowledge: {
    why: "Domain interviews start with basics; weak concepts end the interview early.",
    steps: [
      "List the 15 core concepts of your specialisation (for Marketing: STP, 4Ps, funnel, CAC, brand equity…).",
      "For each, write a one-line definition and one real company example.",
      "Revise 3 concepts a day; teach one to a friend in 2 minutes.",
      "Take a short quiz from your PGDM notes every weekend.",
    ],
    drill: "Explain 3 concepts a day aloud in 60 seconds each, with an Indian company example.",
    check: "You can define and give an example for all 15 core concepts without notes.",
  },
  business_application: {
    why: "Interviewers want to see that you can use a concept in a real business situation.",
    steps: [
      "For each concept you know, ask: where did a real company use this?",
      "Read one short case a week (Economic Times, Business Standard, company annual report).",
      "Practise: \"If I were the manager at ___, I would ___ because ___\".",
      "Use your internship: how would you improve one thing you saw there?",
    ],
    drill: "Pick one company each week (for example Amul, Zomato, HUL) and explain how it uses 2 concepts from your subject.",
    check: "Each concept you mention comes with a company example.",
  },
  analytical_reasoning: {
    why: "Recruiters test whether you can read numbers and draw a sensible conclusion.",
    steps: [
      "Practise quick maths: percentages, growth, margins, break-even.",
      "When given data, say the trend first, then the reason, then the action.",
      "Think aloud: \"Sales rose 20% but profit fell, so costs may have risen…\".",
      "Do 10 minutes of data interpretation from an aptitude book daily.",
    ],
    drill: "Take one chart from a business newspaper daily and say in 60 seconds: what it shows, why, and what a company should do.",
    check: "You can explain a chart in trend, reason, action order.",
  },
  problem_solving: {
    why: "Case questions check how you break a problem down, not only the final answer.",
    steps: [
      "Use a simple frame: define the problem, list causes, options, recommendation.",
      "Ask one clarifying question before solving.",
      "Give 2–3 options and pick one with a reason.",
      "Finish with the risk and how you would check results.",
    ],
    drill: "Solve one mini case a day (\"sales of a product fell 15%, why?\") using the frame, out loud in 3 minutes.",
    check: "Your answer has a clear problem statement, options and one recommendation.",
  },
  industry_awareness: {
    why: "Knowing what is happening in your target industry shows real interest.",
    steps: [
      "Follow your target industry for 10 minutes daily (ET Prime, Inc42, company LinkedIn pages).",
      "Note 3 big trends and 3 big companies with one recent move each.",
      "Know the main numbers: market size, growth, top players.",
      "Prepare one opinion: \"I think ___ will grow because ___\".",
    ],
    drill: "Keep a one-page industry note: trends, leaders, recent news, your view. Update it every Sunday.",
    check: "You can talk for 2 minutes about your target industry with recent examples.",
  },
  commercial_judgment: {
    why: "Companies want people who think about cost, profit and risk.",
    steps: [
      "For any idea, ask: what does it cost, what does it earn, what can go wrong?",
      "Learn basic terms: margin, ROI, payback, unit economics.",
      "Compare two options using money and risk, not only opinion.",
      "Read how a company priced a product or cut costs, and judge it.",
    ],
    drill: "Every day, pick one product you use and estimate its price, cost and margin in 2 minutes aloud.",
    check: "Your recommendations mention cost, benefit and risk.",
  },
  ethical_business_judgment: {
    why: "Recruiters check that you will act responsibly under pressure.",
    steps: [
      "Use a simple test: is it legal, is it fair to customers and team, would I be fine if it were public?",
      "Prepare one story where you chose the right thing over the easy thing.",
      "In dilemma questions, state the conflict, your choice and the reason.",
      "Read 2 real cases of corporate mistakes and what the company should have done.",
    ],
    drill: "Discuss one business dilemma a week with a friend and defend your decision in 2 minutes.",
    check: "Your answer to a dilemma names the stakeholders and gives a clear, fair decision.",
  },
  camera_engagement: {
    why: "Looking at the camera feels like eye contact to the interviewer.",
    steps: [
      "Place your camera at eye level (books under the laptop or phone).",
      "Put a small sticker next to the camera and look at it while speaking.",
      "Look at the screen only when listening, at the camera when answering.",
      "Close other windows so your eyes do not wander.",
    ],
    drill: "Record a 2-minute self-introduction looking only at the camera; watch it and note when you looked away.",
    check: "You look at the camera for most of your answer.",
  },
  posture_and_steadiness: {
    why: "Steady, upright posture looks confident and calm.",
    steps: [
      "Sit straight with your back supported, feet flat on the floor.",
      "Keep the device on a stable surface, not in your hand.",
      "Rest hands on the table; use small hand gestures only.",
      "Avoid swivel chairs, or keep it still.",
    ],
    drill: "Do a 5-minute mock answer on camera and watch it without sound: note any rocking or slouching.",
    check: "You stay upright and still through a full answer.",
  },
  expression_and_energy: {
    why: "A warm expression and some energy make you memorable.",
    steps: [
      "Smile when you greet and when you finish an answer.",
      "Nod slightly while listening.",
      "Raise your voice energy a little above normal conversation.",
      "Stand up and stretch for one minute before the interview.",
    ],
    drill: "Record your self-introduction twice: once normal, once with a smile and more energy. Compare which sounds better.",
    check: "You look engaged, not flat, when you watch your recording.",
  },
  framing_and_lighting: {
    why: "A clear, well-lit face helps the interviewer connect with you.",
    steps: [
      "Sit facing a window or lamp; never with a window behind you.",
      "Frame head and shoulders, with a little space above your head.",
      "Keep the camera about an arm's length away.",
      "Clean the camera lens before you start.",
    ],
    drill: "Before every practice, open the camera and check: face bright, shoulders visible, nothing cut off.",
    check: "Your face is evenly lit and fully in the frame.",
  },
  distraction_free_setting: {
    why: "A quiet, plain background keeps attention on you.",
    steps: [
      "Use a plain wall or a tidy corner behind you.",
      "Tell family or roommates the interview time; close the door.",
      "Silence your phone and close notification apps.",
      "Use earphones to cut echo and outside noise.",
    ],
    drill: "Do one practice interview in your chosen spot at the same time of day as the real interview.",
    check: "Nothing moves or makes noise behind you during the practice.",
  },
};

// Skill ids look like "communication_clarity", "HR:answer_relevance", "DOMAIN:problem_solving" or "presence:camera_engagement".
export function tipFor(skillId: string): SkillTip | null {
  const key = skillId.includes(":") ? skillId.split(":")[1] : skillId;
  return TIPS[key] ?? null;
}
