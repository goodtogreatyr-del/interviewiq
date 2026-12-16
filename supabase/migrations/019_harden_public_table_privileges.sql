-- INTERVIEWIQ: Remove unnecessary privileges from public application tables.
-- Migration 019. Safe to re-run: REVOKE and ALTER DEFAULT PRIVILEGES are idempotent.
-- Preserve authenticated SELECT grants; RLS policies continue to govern visible rows.

revoke truncate, references, trigger, maintain
on table
  public.colleges,
  public.college_memberships,
  public.student_profiles,
  public.interview_sessions,
  public.assessment_reports,
  public.student_invitations
from anon, authenticated;

-- Prevent the same unnecessary privileges being re-granted automatically
-- when future public tables are created by the postgres migration owner.
alter default privileges for role postgres in schema public
revoke truncate, references, trigger, maintain on tables
from anon, authenticated;

-- This function is registered as a PostgreSQL event-trigger handler.
-- Ordinary API roles must not have direct EXECUTE permission on it.
revoke all on function public.rls_auto_enable()
from public, anon, authenticated;
