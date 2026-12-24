// The runbook is the single source of truth for "something is wrong, what do I do".
// The health panel shows these steps, and the Techie Hustle assistant answers from the same text,
// so the screen and the assistant can never drift apart.

export type Fix = { id: string; title: string; when: string; steps: string[]; note?: string };

export const RUNBOOK: Fix[] = [
  {
    id: "video-not-saving",
    title: "Interview videos are not saving",
    when: "Students see that the video could not be saved, or video-upload errors appear in the error list.",
    steps: [
      "Ask the student to check the internet and press Try saving again before closing the page.",
      "If it happens to many students, open supabase.com and the project interviewiq-production.",
      "Open Storage, then the interview-videos bucket, and check how much space is used.",
      "The free Supabase plan holds 1 GB in total, about 25 to 50 interviews. If it is full, upgrade the plan.",
    ],
    note: "Videos are deleted automatically after 15 days. The score and the analysis are saved separately and are not lost.",
  },
  {
    id: "database-down",
    title: "Database light is red",
    when: "Students cannot sign in, pages show errors, or the health check says database: false.",
    steps: [
      "Open supabase.com and sign in.",
      "Open the project named interviewiq-production.",
      "If a banner says the project is paused, press Restore. It takes two to three minutes.",
      "If it is not paused, open Project Settings, then Database, and check the service status there.",
      "Reload the health page. The Database light should turn green.",
    ],
    note: "A paused project is the usual cause on a free Supabase plan after a quiet week.",
  },
  {
    id: "openai-missing",
    title: "Interview voice key is red",
    when: "No student can start an HR or Domain interview. The health check says openai_key: false.",
    steps: [
      "Open hpanel.hostinger.com and sign in.",
      "Open the InterviewIQ application, then Environment Variables.",
      "Check that OPENAI_API_KEY exists and has a value. Type the key yourself, never paste it into a chat.",
      "Save, then restart the application.",
      "Wait two minutes and reload the health page.",
    ],
    note: "Interviews stop completely without this key, so this is the most urgent one to fix.",
  },
  {
    id: "apify-missing",
    title: "Job search key is red",
    when: "Job fetching does not run. Interviews are not affected.",
    steps: [
      "Open hpanel.hostinger.com, then the InterviewIQ application, then Environment Variables.",
      "Check that APIFY_TOKEN exists and has a value.",
      "Save and restart the application.",
    ],
  },
  {
    id: "site-down",
    title: "The whole site does not open",
    when: "The address shows an error or keeps loading, and /api/health does not answer at all.",
    steps: [
      "Open hpanel.hostinger.com and open the InterviewIQ application.",
      "Press Restart.",
      "If it still fails, open Deployments and check whether the last deployment failed.",
      "If a deployment failed, the last code change is the cause. Tell your developer which deployment is red.",
    ],
  },
  {
    id: "voice-not-connecting",
    title: "Students say the interview does not start or the voice drops",
    when: "Stuck interviews jump up, or several students report the same thing on the same network.",
    steps: [
      "Ask one student to try on mobile data instead of the college Wi-Fi. If it works there, the college firewall is blocking the call.",
      "Ask students to use a headset and sit in a quiet room.",
      "If the firewall is the cause, a TURN relay is needed. Create it at Cloudflare Realtime, then add NEXT_PUBLIC_TURN_URLS, NEXT_PUBLIC_TURN_USERNAME and NEXT_PUBLIC_TURN_CREDENTIAL in Hostinger and restart.",
    ],
    note: "The app already uses free STUN servers, which handle most networks. TURN is only for networks that block the call entirely.",
  },
  {
    id: "quota",
    title: "A student has used all their interviews",
    when: "A student sees: you have used all 5 practice interviews of this type.",
    steps: [
      "Open Manage job search and scroll down to System health.",
      "In the box called Give one student extra interviews, choose the student.",
      "Choose HR or Domain, choose how many extra, and press Save.",
    ],
    note: "The saved number replaces the earlier one, it does not add to it. To change the limit for the whole college, a developer runs one line of SQL in Supabase.",
  },
  {
    id: "reports-missing",
    title: "An interview finished but no report appeared",
    when: "Assessed after completion is well below 100 percent, or a student says their report is missing.",
    steps: [
      "Open Manage job search and scroll down to System health and read the recent errors list. Look for hr-assess or domain-assess.",
      "If the error mentions the model or a rate limit, the OpenAI account hit a limit. Check usage at platform.openai.com.",
      "If there is no error at all, the student most likely closed the tab before the interview finished.",
    ],
  },
  {
    id: "uptime",
    title: "Set up an alert for when the site goes down",
    when: "You want to know about an outage before a student tells you.",
    steps: [
      "Create a free account at uptimerobot.com.",
      "Press Add New Monitor and choose HTTP(S).",
      "Put https://interviewiq.worldofopportunities.in/api/health as the URL.",
      "Set the interval to 5 minutes, add your email, and save.",
    ],
    note: "That address carries no student data, no names and no keys, only true or false for each check.",
  },
];

export const RUNBOOK_TEXT = RUNBOOK.map((f) =>
  `## ${f.title}\nWhen: ${f.when}\nSteps:\n${f.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}${f.note ? `\nNote: ${f.note}` : ""}`,
).join("\n\n");
