# INTERVIEWIQ

AI-powered interview practice and placement-readiness platform for MBA colleges.

## Current MVP foundation

- English-only student and placement-team interface
- Placement dashboard starter
- Student interview portal starter
- HR and Domain interview tracks
- Multi-college product direction documented

## Planned architecture

- **Frontend:** Next.js App Router, React, TypeScript, Tailwind CSS
- **Backend:** Node.js API (planned)
- **Database:** PostgreSQL (planned)
- **AI interviews:** OpenAI Realtime API over browser WebRTC (planned)
- **Hosting:** Hostinger Business Web Hosting, subject to deployment compatibility checks

## Local development

Requirements: Node.js 20.9 or later and npm.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Important implementation notes

This repository currently contains the initial frontend foundation only. Authentication, tenant isolation, database persistence, live voice sessions, evaluation, exports, and scheduled email reports are not yet implemented.

Never commit API keys, passwords, database credentials, student personal data, or other secrets. Use environment variables and a private secret manager for future deployments.

## Product principles

- Placement teams are the institutional customers.
- Students complete English-language HR and specialization/domain interviews.
- Reports should be explainable and based on job-relevant evidence.
- Do not score accent, gender, disability, or other irrelevant personal traits.
- Practice scores are readiness indicators, not standalone hiring decisions.
- College data must be isolated by tenant before real student data is introduced.

## Next milestones

1. Confirm the frontend foundation builds successfully.
2. Add authentication and role-based access.
3. Add PostgreSQL schema and tenant isolation.
4. Implement interview session orchestration.
5. Integrate browser-based realtime voice interviews.
6. Add evidence-based evaluation and placement analytics.
7. Add weekly placement-head summaries.
8. Test capacity, privacy, security, and deployment before a college pilot.
