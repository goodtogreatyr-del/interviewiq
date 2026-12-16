-- INTERVIEWIQ: Enforce college-aware student ownership
-- Historical migration 002.
-- This records the additional constraints manually applied after migration 001.
-- The live Supabase project already contains these changes.
-- Do not run this file against the existing project again.

alter table public.student_profiles
  add constraint student_profiles_id_college_id_unique
  unique (id, college_id);

alter table public.interview_sessions
  drop constraint if exists interview_sessions_student_id_fkey;

alter table public.interview_sessions
  add constraint interview_sessions_student_college_fkey
  foreign key (student_id, college_id)
  references public.student_profiles(id, college_id)
  on delete cascade;
