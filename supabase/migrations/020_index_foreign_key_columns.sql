-- INTERVIEWIQ: Add covering indexes for frequently joined foreign-key columns.
-- Migration 020. These indexes cover the current composite/single-column foreign keys
-- flagged by Supabase Database Advisor. Existing indexes and application data are unchanged.

create index if not exists idx_assessment_reports_interview_college
  on public.assessment_reports (interview_id, college_id);

create index if not exists idx_interview_sessions_student_college
  on public.interview_sessions (student_id, college_id);

create index if not exists idx_student_invitations_created_by
  on public.student_invitations (created_by);
