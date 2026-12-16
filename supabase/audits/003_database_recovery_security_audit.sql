-- INTERVIEWIQ: Database recovery and security audit
-- Read-only audit. Does not modify database objects or data.

select
  'RLS' as object_type,
  c.relname as object_name,
  'row level security' as object_detail,
  jsonb_build_object(
    'enabled', c.relrowsecurity,
    'forced', c.relforcerowsecurity
  )::text as definition
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'colleges',
    'college_memberships',
    'student_profiles',
    'interview_sessions',
    'assessment_reports'
  )

union all

select
  'CONSTRAINT',
  t.relname,
  con.conname,
  pg_get_constraintdef(con.oid)
from pg_constraint con
join pg_class t on t.oid = con.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname in (
    'colleges',
    'college_memberships',
    'student_profiles',
    'interview_sessions',
    'assessment_reports'
  )

union all

select
  'INDEX',
  tablename,
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in (
    'colleges',
    'college_memberships',
    'student_profiles',
    'interview_sessions',
    'assessment_reports'
  )

union all

select
  'POLICY',
  tablename,
  policyname,
  jsonb_build_object(
    'command', cmd,
    'roles', roles,
    'using', qual,
    'with_check', with_check
  )::text
from pg_policies
where schemaname = 'public'
  and tablename in (
    'colleges',
    'college_memberships',
    'student_profiles',
    'interview_sessions',
    'assessment_reports'
  )

union all

select
  'FUNCTION',
  n.nspname || '.' || p.proname,
  pg_get_function_identity_arguments(p.oid),
  pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'app_private'
  and p.proname = 'has_college_role'

order by 1, 2, 3;
