-- INTERVIEWIQ migration 061: the daily video cleanup failed because the API refuses an UPDATE without a WHERE clause.
create or replace function public.expired_interview_videos(p_secret text)
returns text[]
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_paths text[];
begin
  if not exists (select 1 from app_private.video_cleanup c where c.secret = p_secret) then
    raise exception 'Not allowed';
  end if;
  update public.interview_recordings r set deleted_at = now()
   where r.deleted_at is null and r.expires_at < now()
     and not exists (select 1 from storage.objects o where o.bucket_id = 'interview-videos' and o.name = r.path);
  select coalesce(array_agg(t.name), '{}') into v_paths from (
    select o.name from storage.objects o
    where o.bucket_id = 'interview-videos' and o.created_at < now() - interval '15 days'
    order by o.created_at limit 500) t;
  update app_private.video_cleanup set last_run_at = now(), last_waiting = coalesce(array_length(v_paths, 1), 0)
   where only_row;
  return v_paths;
end;
$function$;
revoke all on function public.expired_interview_videos(text) from public;
grant execute on function public.expired_interview_videos(text) to anon, authenticated;
