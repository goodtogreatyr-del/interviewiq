-- INTERVIEWIQ: Safe, minimal placement-staff directory for assignment management.
-- Migration 022. Only college administrators and placement heads can list staff.
-- Returns work email, user ID, and assigned batch IDs; no auth metadata or secrets.

create or replace function public.list_college_placement_staff(p_college_id uuid)
returns table (
  staff_user_id uuid,
  staff_email text,
  assigned_batch_ids uuid[]
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not app_private.has_college_role(
    p_college_id,
    array['college_admin', 'placement_head']
  ) then
    raise exception 'Not authorized to view placement staff';
  end if;

  return query
  select
    m.user_id,
    u.email::text,
    coalesce(
      array_agg(a.batch_id order by a.created_at)
        filter (where a.batch_id is not null),
      array[]::uuid[]
    )
  from public.college_memberships m
  join auth.users u on u.id = m.user_id
  left join public.placement_staff_batch_assignments a
    on a.college_id = m.college_id
   and a.staff_user_id = m.user_id
  where m.college_id = p_college_id
    and m.role = 'placement_staff'
  group by m.user_id, u.email
  order by u.email;
end;
$function$;

revoke all on function public.list_college_placement_staff(uuid) from public, anon;
grant execute on function public.list_college_placement_staff(uuid) to authenticated;
