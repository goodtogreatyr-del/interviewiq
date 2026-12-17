# INTERVIEWIQ — JIMS Kalkaji Demo Runbook

**Target demo date:** Monday, December 21, 2026  
**Recommended duration:** 8–12 minutes  
**Primary story:** A student completes a Domain interview, receives an evidence-based practice report, and the Placement Team sees the result in the college dashboard.

## Before the demo

- Use the computer and browser where the local app has been tested.
- Confirm the repository is on the latest `main` branch.
- Confirm `.env.local` contains the correct Supabase URL, Supabase publishable key, and server-side OpenAI API key. Never display or share secret values.
- Pull the latest `main` branch. Double-click `start-demo.bat` from the project folder; it checks for `.env.local`, installs dependencies if `node_modules` is missing, and runs `npm run dev`. Alternatively, run `npm ci` and `npm run dev` from CMD.
- Keep the launcher/CMD window open while demonstrating.
- Use a dedicated demo student account and a separate college-admin account. Do not display passwords.
- Use separate browser profiles (or a normal browser and an Incognito window) so the admin and student sessions do not overwrite each other.
- Test the exact microphone, speaker/headphones, browser, and network that will be used in the demo. Allow microphone access before the session.
- Close other apps/tabs that may play audio or trigger microphone use.

## 8–12 minute demonstration flow

### 1. Placement Team view (2 minutes)

Sign in with the college-admin account and open:

- `/workspace/overview` — student count, completed interviews, pending sessions, and practice-score summary.
- `/workspace/students` — student roster, specialization, batch and placement access controls.
- `/workspace/activity` — interview records and assessment status.
- `/workspace/analytics` — HR/Domain, competency, specialization, batch, and monthly practice insights.

Explain that scores are practice/readiness indicators, not hiring decisions. Do not imply the current small test dataset represents institutional outcomes.

### 2. Student Domain interview (4–6 minutes)

In a separate browser profile, sign in using the demo student account and open `/student`.

Select:
- Interview type: **Domain Interview**
- MBA specialization: **Sales & Distribution**
- Industry track: **FMCG**

Explain the consent notice. Tick the consent checkbox only after it has been reviewed, then start the interview and allow microphone access.

Let the interviewer ask questions and answer 4–5 substantive questions so the demonstration has enough evidence for a useful report. The assessment endpoint accepts a minimum of three candidate-response turns, but the demo should aim for more. For the Sales & Distribution/FMCG scenario, the interviewer is instructed to explore areas such as:
- sales planning, segmentation and territory design;
- route-to-market and channel strategy;
- distributor/dealer management and retail execution;
- sales-force effectiveness, demand forecasting and trade promotions;
- pricing, negotiation, revenue, margin and relevant KPIs.

Speak one answer at a time and allow the interviewer to finish. Use the mute control only when needed. End the interview from the page; wait for transcript saving/completion to finish.

### 3. Assessment and report (2 minutes)

Select **Generate my Domain assessment** after the interview has ended. The report requires at least three substantive candidate-response turns; aim for 4–5 during the demo for a more useful evidence sample.

Show:
- overall practice indicator;
- eight domain competencies;
- strengths and improvement areas;
- transcript-linked evidence and recommendations;
- saved report history.

Never describe the score as a hiring decision or a prediction of job performance.

### 4. Placement Team result (1–2 minutes)

Return to the admin browser profile and refresh:
- Interview Activity to show the completed Domain interview and report status.
- Analytics & reports to show the saved report and Domain metrics.

Allow a brief refresh delay if the page was already open before the assessment was saved.

### 5. AI Copilot preview (2–3 minutes)

Open the Copilot launcher using **Ask INTERVIEWIQ** at the bottom-right of the Student Portal or Placement Workspace.

Student examples:
- "Summarize my latest interview and tell me what to improve."
- "What are my strongest and weakest competencies?"

Placement-team examples:
- "Which competencies have the most improvement gaps?"
- "Show the top students by latest report score in the last 90 days."
- "Find completed interviews awaiting assessment reports in my assigned batches."

Show that the same assistant changes its available data tools according to the signed-in role. Student answers are limited to the student's own records. Placement-staff results follow assigned-batch permissions.

Use **Download Excel report** to generate a real multi-sheet workbook. Open it before the demo to confirm the tabs and contents. The workbook contains only records visible to the signed-in account.

The **Email report to me** control is enabled only after the server has a Resend API key and verified sender address configured, and the signed-in account has a confirmed email. It sends only to that signed-in user's own verified email. Do not present email delivery as live until a real test email has been accepted and received.

The Copilot currently provides read-only interview analytics, summaries, activity, competency gaps, ranking and workbook export. It does not yet perform arbitrary student/batch edits, send to arbitrary recipients, run scheduled weekly digests, or synchronize Google Sheets.

## Fallback plan

- If the Domain voice session fails, do not repeatedly start sessions. Capture the visible error, return to the student portal, and use the HR track only if it has already passed a fresh microphone test.
- If the assessment cannot be generated, show the already-tested dashboard and analytics, and state clearly that the live assessment step is under validation. Do not fabricate a report or use a synthetic score as a real student result.
- If the voice does not sound distinctly Indian, describe this accurately as an outstanding voice-quality limitation. The current Realtime voice can be prompted toward Indian English, but the accent is not guaranteed to be fully regional. A migration to a different voice service has deliberately not been approved.
- If network or microphone access is unreliable, use the dashboard walkthrough and explain that the live voice portion depends on browser microphone permission and a stable connection.

## Local URLs

These addresses work only on the computer running `npm run dev`:

- Login: http://localhost:3000/login
- Student portal: http://localhost:3000/student
- Placement overview: http://localhost:3000/workspace/overview
- Student directory: http://localhost:3000/workspace/students
- Interview activity: http://localhost:3000/workspace/activity
- Analytics & reports: http://localhost:3000/workspace/analytics
- Interview tracks catalog: http://localhost:3000/workspace/tracks
- Student invitations: http://localhost:3000/admin/invitations

**Deployment note:** These are local-development URLs. A public production deployment and custom-domain smoke test are not yet confirmed. For an in-person demo, the local app can be shown from the computer running it. A remote attendee cannot open that localhost URL directly; they need a deployed environment or screen sharing.

## Demo sign-off checklist

- [ ] Latest code pulled and app restarted
- [ ] Admin login verified
- [ ] Student login verified in a separate browser profile
- [ ] Domain specialization and industry options verified
- [ ] Consent gate verified
- [ ] Microphone permission and live connection verified
- [ ] At least three candidate answers captured in transcript
- [ ] Interview completion confirmed
- [ ] Domain assessment generated and saved
- [ ] Student report history refreshed
- [ ] Admin Interview Activity shows the completed interview/report
- [ ] Admin Analytics reflects the new Domain assessment
- [ ] No secret keys, passwords, or unrelated student records shown during the demo
