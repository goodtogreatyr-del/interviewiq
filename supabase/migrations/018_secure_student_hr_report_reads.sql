-- INTERVIEWIQ: Allow authenticated users to read assessment reports through RLS.
-- Migration 018. RLS policies continue to restrict students to their own reports
-- and placement roles to reports within their authorized college.

grant select on table public.assessment_reports to authenticated;
