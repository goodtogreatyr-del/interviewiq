-- INTERVIEWIQ: Verify initial database tables
-- Read-only verification query. Safe to run again.

select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'colleges',
    'college_memberships',
    'student_profiles',
    'interview_sessions',
    'assessment_reports'
  )
order by table_name;
