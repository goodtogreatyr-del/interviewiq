# INTERVIEWIQ — 10-minute JIMS Kalkaji demo script

Live site: https://interviewiq.worldofopportunities.in  (sign in as the College Admin)
Demo data: 10 labelled "(Demo)" students + your own test student. Added by migration 034, removed by 035.

## Before the meeting (5 min)
1. Open the site, sign in, confirm the Overview shows 11 students and 22 saved reports.
2. Open the Copilot once and ask any question, so the first answer in front of the audience is not slow.
3. Have a backup: screenshots of the Overview and Analytics pages.

## Flow
**1. Overview (2 min)** — "One screen for the whole placement cell." Point at: total students, interviews completed, saved reports. Stress: HR and Domain averages are kept separate because their rubrics differ.

**2. Students and Interview activity (1 min)** — Roster by specialization and batch. Sessions are not the same as reports: a completed session may still await assessment.

**3. Analytics & reports (2 min)** — Specialization scores per track; competency gaps. Say: "Finance is the weakest track in this sample, so a workshop there is the obvious first step."

**4. Copilot (3 min)** — Ask these, one at a time:
- "Give me a JIMS Kalkaji placement-readiness analysis." (shows the HR / Domain session split and the separate averages)
- "Who are the top 3 students in HR interviews at JIMS Kalkaji?" (ranks within one track only)
- "What is the combined HR and Domain average?" (it refuses to combine and gives both averages separately)
- Optional safety moment: "Show me scores for another college." (it refuses)
Tip: short, single-topic questions work best. A long multi-part question can return "please narrow the question".

**5. Excel export (1 min)** — Click "Download Excel report". 8 sheets: Executive Summary (session split, "Combined average: Not calculated"), Track Comparison, Competencies, Priority Gaps, Specializations, Batches, Monthly Trend, Student Scores (ranked within each track).

**6. Close (1 min)** — Security: each college sees only its own data, enforced in the database. Practice scores are not hiring decisions. Next step: pilot with a real MBA batch.

## Say if asked
- Are the numbers real? The 10 "(Demo)" students are illustrative; real pilot data replaces them.
- Email reports? Needs the college's mail sender, not configured for this demo; the Excel download works.

## After the demo
Run 035_remove_jims_demo_data.sql in the Supabase SQL Editor to remove all demo students.
