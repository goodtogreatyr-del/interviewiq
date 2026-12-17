# INTERVIEWIQ

AI-powered interview practice and placement-readiness platform for MBA colleges. The first institutional pilot is being prepared with JIMS Kalkaji.

## Current product foundation

### Student experience
- Authenticated student portal with college invitation and membership checks.
- English-language HR and Domain voice interview tracks.
- HR practice covering self-introduction, motivation, teamwork, leadership, conflict resolution, adaptability, and behavioral examples.
- Domain interviews across Finance, Marketing, Sales & Distribution, Human Resources, Operations, Business Analytics, and Strategy & Consulting.
- Industry context options: Banking, FMCG, Information Technology, E-commerce, Manufacturing, and Consulting.
- Browser WebRTC voice sessions using the OpenAI Realtime API.
- Explicit consent capture before voice interviews; transcript and assessment report persistence.
- Structured, evidence-based practice assessments and student report history.

### Placement-team experience
- College-admin and placement-team role checks.
- Placement overview with student, interview, completion, and assessment metrics.
- Student directory with search, specialization and batch filtering, batch management, and placement-staff assignment workflows.
- Interview activity with interview filters and saved assessment status.
- Analytics for competencies, HR vs Domain, specialization, batches, and monthly activity.
- Invitation workflow for student onboarding.
- Batch-scoped access for placement staff and row-level security in Supabase.

### Security and assessment principles
- Supabase Auth, PostgreSQL, row-level security, and college-scoped data access.
- Student consent is checked server-side and stamped on each newly created interview session.
- OpenAI API keys remain server-side and must never be committed.
- Assessment criteria measure answer relevance and job-related business competencies, not accent, gender, disability, age, ethnicity, or personal background.
- Scores are practice/readiness indicators, not hiring decisions.

## Demo readiness: current scope

The following core pages have been manually opened and visually checked during local testing:
- Login and student invitation workflow
- Placement overview
- Student directory
- Interview activity
- Analytics & reports
- Interview tracks catalog
- Student portal and Domain specialization/industry selectors

GitHub Actions validates TypeScript and runs a production build on pushes to `main`.

**Still requires a real end-to-end device test before a college demo:** a fresh HR interview and a Domain interview using the demo student's microphone, saved transcript, generated assessment, student report history, and placement-team visibility. Voice accent quality also needs human validation; prompt and microphone noise-reduction settings improve the request but cannot guarantee a particular accent.

## AI Copilot roadmap

See [AI_COPILOT_SPEC.md](./AI_COPILOT_SPEC.md) for the role-aware conversational assistant, interview analytics, Excel workbooks, email delivery, privacy controls, and phased implementation plan.

## Demo runbook

See [DEMO_RUNBOOK.md](./DEMO_RUNBOOK.md) for the JIMS Kalkaji demonstration flow, preflight checks, fallback plan, and sign-off checklist.

## Local development

Requirements: Node.js 20.9 or later and npm.

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Create `.env.local` using the variable names in `.env.example`. Keep real values local or in the deployment provider's secret manager.

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open the application at http://localhost:3000.

The Supabase project must have the repository migrations applied. The current migration sequence in this repository includes the initial foundation, secure HR interview/report support, placement access and analytics, Domain interview support, student consent, and Sales & Distribution specialization support.

## Demo URLs (local development)

- Login: http://localhost:3000/login
- Student portal: http://localhost:3000/student
- Placement overview: http://localhost:3000/workspace/overview
- Student directory: http://localhost:3000/workspace/students
- Interview activity: http://localhost:3000/workspace/activity
- Analytics & reports: http://localhost:3000/workspace/analytics
- Interview tracks catalog: http://localhost:3000/workspace/tracks
- Student invitations: http://localhost:3000/admin/invitations

These are local-development URLs. They work only on the computer running `npm run dev`; they are not a public deployment URL.

## Not yet production-ready

The following work remains before a live institutional rollout:
- Full real-device HR and Domain voice/interview/report regression testing.
- Human review of accent consistency, interruption behavior, noisy-room handling, and browser/device compatibility.
- College-level track configuration and custom rubric/question management.
- Weekly Placement Head email digest and notification settings.
- Final batch setup and placement-staff account/assignment setup for the college.
- Retention/deletion policy sign-off, privacy review, backup/restore drill, load testing, monitoring, and production security review.
- Production hosting, domain/DNS configuration, and deployment smoke tests.

Do not use the current development project for high-volume or sensitive live student use until the above production work is completed and the hosting/database plans are sized appropriately.

## Product principles

- Placement teams are the institutional customers; students take the practice interviews.
- College data must remain tenant-isolated and access must follow college role and batch assignment.
- Assessment insights support student development and must not be used as automated hiring decisions.
- Never commit API keys, passwords, database credentials, student personal data, or other secrets.
