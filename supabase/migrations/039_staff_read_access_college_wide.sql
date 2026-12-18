-- INTERVIEWIQ: Placement staff get read-only, college-wide visibility.
-- Migration 039. Product decision: placement_staff see the same students,
-- interviews, reports, batches and analytics as admins of their own college.
-- This only widens READ access inside the staff member's own college.
-- Writes are unchanged: creating batches, assigning students/staff and
-- inviting or removing students stay restricted to college_admin / placement_head
-- (enforced by the validated RPCs). Students and other colleges are unaffected.

create or replace function app_private.can_access_student(
  target_student uuid,
  target_college uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.student_profiles s
    where s.id = target_student
      and s.college_id = target_college
      and (
        (
          s.user_id = (select auth.uid())
          and app_private.has_college_role(target_college, array['student'])
        )
        or app_private.has_college_role(
          target_college,
          array['college_admin', 'placement_head', 'placement_staff']
        )
      )
  );
$function$;

drop policy if exists "Authorized members can view batches" on public.college_batches;
create policy "Authorized members can view batches"
on public.college_batches
for select
to authenticated
using (
  app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff'])
  or app_private.is_student_assigned_to_batch(college_id, id)
);
