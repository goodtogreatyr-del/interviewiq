-- INTERVIEWIQ: Remove the JIMS Kalkaji demo data added by migration 034.
-- Migration 035. Deletes only rows whose email ends with @demo.interviewiq.invalid
-- (sessions and reports are removed automatically by cascade) and the demo batch.
-- Real student data is never touched. Run only when the demo is finished.

delete from public.student_profiles
where email like '%@demo.interviewiq.invalid';

delete from public.college_batches b
where b.name = 'MBA 2025-27 (Demo)'
  and not exists (select 1 from public.student_profiles s where s.batch_id = b.id);
