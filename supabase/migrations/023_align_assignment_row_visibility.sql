-- INTERVIEWIQ: Ensure only active placement staff can read their own assignment rows.
-- Migration 023. Student and interview visibility was already limited to active assignments;
-- this aligns assignment-metadata reads with the same rule.

drop policy if exists "Leaders and assigned staff can view assignments"
  on public.placement_staff_batch_assignments;

create policy "Leaders and active assigned staff can view assignments"
on public.placement_staff_batch_assignments
for select
to authenticated
using (
  app_private.has_college_role(
    college_id,
    array['college_admin', 'placement_head']
  )
  or (
    staff_user_id = (select auth.uid())
    and app_private.is_staff_assigned_to_batch(college_id, batch_id)
  )
);
