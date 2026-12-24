-- INTERVIEWIQ migration 060: student-wise video rights, 15-day recordings, deep video review.
--
-- Four ways to practise:
--   audio  - Voice interview                         everyone
--   frames - Video interview (picture every 20s)     everyone
--   full   - Video interview - Intense (every 5s)    only students the placement team picks
--   deep   - Video Interview-Deep & Intense          only students the placement team picks
--
-- Every video interview is recorded with the student's consent into a private bucket. Access ends exactly
-- 15 days after upload, and a daily job removes the file itself through the Storage API.

-- ---------------------------------------------------------------- student-wise rights
alter table public.student_profiles add column if not exists video_intense_allowed boolean not null default false;
alter table public.student_profiles add column if not exists video_deep_allowed boolean not null default false;
alter table public.student_profiles add column if not exists video_access_updated_at timestamptz;
alter table public.student_profiles add column if not exists video_access_updated_by uuid;

-- the college-wide depth picker is replaced by the rights above
update public.colleges set interview_video_mode = 'student_choice' where interview_video_mode <> 'student_choice';
drop function if exists public.set_college_video_mode(text);

alter table public.interview_sessions drop constraint if exists interview_sessions_media_mode_check;
alter table public.interview_sessions add constraint interview_sessions_media_mode_check
  check (media_mode in ('audio', 'video', 'frames', 'full', 'deep'));

-- null means "leave this right as it is"
create or replace function public.set_student_video_access(p_student_ids uuid[], p_intense boolean default null, p_deep boolean default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if coalesce(array_length(p_student_ids, 1), 0) not between 1 and 2000 then
    raise exception 'Choose between 1 and 2000 students';
  end if;
  if exists (
    select 1 from unnest(p_student_ids) as x(id)
    left join public.student_profiles s on s.id = x.id
    where s.id is null or not exists (
      select 1 from public.college_memberships m
      where m.college_id = s.college_id and m.user_id = auth.uid() and m.role in ('college_admin', 'placement_head'))
  ) then
    raise exception 'Only a college admin or placement head can change video rights for their own students';
  end if;

  update public.student_profiles s
     set video_intense_allowed = coalesce(p_intense, s.video_intense_allowed),
         video_deep_allowed = coalesce(p_deep, s.video_deep_allowed),
         video_access_updated_at = now(),
         video_access_updated_by = auth.uid()
   where s.id = any(p_student_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;
revoke all on function public.set_student_video_access(uuid[], boolean, boolean) from public, anon;
grant execute on function public.set_student_video_access(uuid[], boolean, boolean) to authenticated;

create or replace function public.get_my_interview_quota()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_student uuid;
  v_hr_limit integer;
  v_dom_limit integer;
  v_hr_extra integer;
  v_dom_extra integer;
  v_intense boolean;
  v_deep boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  select m.college_id into v_college from public.college_memberships m
   where m.user_id = auth.uid() and m.role = 'student' order by m.created_at limit 1;
  if v_college is null then
    raise exception 'Active student membership required';
  end if;
  select s.id, coalesce(s.extra_hr_interviews, 0), coalesce(s.extra_domain_interviews, 0), s.video_intense_allowed, s.video_deep_allowed
    into v_student, v_hr_extra, v_dom_extra, v_intense, v_deep
  from public.student_profiles s where s.user_id = auth.uid() and s.college_id = v_college limit 1;
  if v_student is null then
    raise exception 'Student profile not found';
  end if;
  select c.hr_interview_limit, c.domain_interview_limit into v_hr_limit, v_dom_limit
  from public.colleges c where c.id = v_college;

  return jsonb_build_object(
    'video_modes', to_jsonb(array_remove(array['frames', case when v_intense then 'full' end, case when v_deep then 'deep' end], null)),
    'hr', jsonb_build_object(
      'used', app_private.interview_attempts(v_student, v_college, 'HR'),
      'limit', case when v_hr_limit is null then null else v_hr_limit + v_hr_extra end),
    'domain', jsonb_build_object(
      'used', app_private.interview_attempts(v_student, v_college, 'DOMAIN'),
      'limit', case when v_dom_limit is null then null else v_dom_limit + v_dom_extra end));
end;
$function$;
revoke all on function public.get_my_interview_quota() from public, anon;
grant execute on function public.get_my_interview_quota() to authenticated;

-- the right is checked here, in the database, and not only by hiding a button
create or replace function public.set_interview_media(p_interview uuid, p_mode text, p_camera_consent boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
  v_intense boolean;
  v_deep boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_mode not in ('audio', 'frames', 'full', 'deep') then
    raise exception 'Unsupported interview mode';
  end if;
  if p_mode <> 'audio' and not coalesce(p_camera_consent, false) then
    raise exception 'Camera and recording consent is required for a video interview';
  end if;

  select s.id, s.video_intense_allowed, s.video_deep_allowed into v_student, v_intense, v_deep
  from public.interview_sessions i
  join public.student_profiles s on s.id = i.student_id and s.college_id = i.college_id
  where i.id = p_interview and s.user_id = auth.uid() and i.status = 'in_progress';
  if v_student is null then
    raise exception 'Live interview not found';
  end if;
  if (p_mode = 'full' and not v_intense) or (p_mode = 'deep' and not v_deep) then
    raise exception 'Your placement team has not enabled this video interview for you';
  end if;

  update public.interview_sessions
     set media_mode = p_mode, camera_consent_at = case when p_mode = 'audio' then null else now() end
   where id = p_interview;
end;
$function$;
revoke all on function public.set_interview_media(uuid, text, boolean) from public, anon;
grant execute on function public.set_interview_media(uuid, text, boolean) to authenticated;

-- ---------------------------------------------------------------- recordings
create table if not exists public.interview_recordings (
  id uuid primary key default gen_random_uuid(),
  interview_id uuid not null unique references public.interview_sessions(id) on delete cascade,
  college_id uuid not null references public.colleges(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  path text not null unique,
  mime text not null,
  bytes bigint not null,
  duration_seconds integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 days',
  deleted_at timestamptz,
  deep_status text not null default 'none' check (deep_status in ('none', 'running', 'done', 'failed')),
  deep_attempts integer not null default 0,
  deep_started_at timestamptz,
  deep_response_id text,
  deep_file_id text,
  deep_error text,
  deep_input_tokens integer,
  deep_output_tokens integer
);
create index if not exists idx_recordings_college on public.interview_recordings(college_id, created_at desc);
create index if not exists idx_recordings_student on public.interview_recordings(student_id, created_at desc);
create index if not exists idx_recordings_expiry on public.interview_recordings(expires_at) where deleted_at is null;

alter table public.interview_recordings enable row level security;
revoke all on public.interview_recordings from anon, authenticated, public;
grant select on public.interview_recordings to authenticated;
drop policy if exists "Own or authorized recordings" on public.interview_recordings;
create policy "Own or authorized recordings" on public.interview_recordings for select to authenticated
using (app_private.can_access_student(student_id, college_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('interview-videos', 'interview-videos', false, 52428800, array['video/webm', 'video/mp4'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- path is always <college>/<student>/<interview>.<webm|mp4>
create or replace function app_private.can_upload_interview_video(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.interview_sessions i
    join public.student_profiles s on s.id = i.student_id and s.college_id = i.college_id
    where s.user_id = auth.uid()
      and i.media_mode in ('frames', 'full', 'deep')
      and i.camera_consent_at is not null
      and i.started_at > now() - interval '1 day'
      and p_name in (i.college_id || '/' || i.student_id || '/' || i.id || '.webm',
                     i.college_id || '/' || i.student_id || '/' || i.id || '.mp4'));
$function$;

create or replace function app_private.can_watch_interview_video(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.interview_sessions i
    where p_name in (i.college_id || '/' || i.student_id || '/' || i.id || '.webm',
                     i.college_id || '/' || i.student_id || '/' || i.id || '.mp4')
      and app_private.can_access_student(i.student_id, i.college_id));
$function$;
revoke all on function app_private.can_upload_interview_video(text) from public, anon;
revoke all on function app_private.can_watch_interview_video(text) from public, anon;
grant execute on function app_private.can_upload_interview_video(text) to authenticated;
grant execute on function app_private.can_watch_interview_video(text) to authenticated;

drop policy if exists "Students upload own interview video" on storage.objects;
create policy "Students upload own interview video" on storage.objects for insert to authenticated
with check (bucket_id = 'interview-videos' and app_private.can_upload_interview_video(name));

drop policy if exists "Authorized people watch interview video for 15 days" on storage.objects;
create policy "Authorized people watch interview video for 15 days" on storage.objects for select to authenticated
using (bucket_id = 'interview-videos' and created_at > now() - interval '15 days' and app_private.can_watch_interview_video(name));

-- The cleanup job has no master key. It may remove a file only after it has expired, and can never read one:
-- the select policy it needs applies to delete requests alone.
drop policy if exists "Expired interview video can be removed" on storage.objects;
create policy "Expired interview video can be removed" on storage.objects for delete to anon, authenticated
using (bucket_id = 'interview-videos' and created_at < now() - interval '15 days');
drop policy if exists "Expired interview video visible to delete only" on storage.objects;
create policy "Expired interview video visible to delete only" on storage.objects for select to anon, authenticated
using (bucket_id = 'interview-videos' and created_at < now() - interval '15 days'
       and storage.allow_any_operation(array['object.delete', 'object.delete_many']));

create or replace function public.register_interview_recording(p_interview uuid, p_path text, p_mime text, p_duration integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_session record;
  v_object record;
begin
  select i.id, i.college_id, i.student_id into v_session
  from public.interview_sessions i
  join public.student_profiles s on s.id = i.student_id and s.college_id = i.college_id
  where i.id = p_interview and s.user_id = auth.uid() and i.media_mode in ('frames', 'full', 'deep');
  if v_session.id is null then
    raise exception 'Video interview not found';
  end if;
  if p_mime not in ('video/webm', 'video/mp4')
     or p_path <> v_session.college_id || '/' || v_session.student_id || '/' || v_session.id || (case p_mime when 'video/mp4' then '.mp4' else '.webm' end) then
    raise exception 'Unexpected recording path';
  end if;
  select o.created_at, coalesce((o.metadata ->> 'size')::bigint, 0) as size into v_object
  from storage.objects o where o.bucket_id = 'interview-videos' and o.name = p_path;
  if not found then
    raise exception 'The recording was not uploaded';
  end if;

  insert into public.interview_recordings (interview_id, college_id, student_id, path, mime, bytes, duration_seconds, created_at, expires_at)
  values (v_session.id, v_session.college_id, v_session.student_id, p_path, p_mime, v_object.size,
          greatest(0, least(coalesce(p_duration, 0), 14400)), v_object.created_at, v_object.created_at + interval '15 days')
  on conflict (interview_id) do update set duration_seconds = excluded.duration_seconds
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.register_interview_recording(uuid, text, text, integer) from public, anon;
grant execute on function public.register_interview_recording(uuid, text, text, integer) to authenticated;

-- ---------------------------------------------------------------- presence results
create or replace function public.attach_presence_scores(p_report_id uuid, p_scores jsonb, p_overall integer)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_mode text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_overall is null or p_overall < 0 or p_overall > 100 then
    raise exception 'Presence score must be between 0 and 100';
  end if;
  select i.media_mode into v_mode
  from public.assessment_reports r
  join public.interview_sessions i on i.id = r.interview_id and i.college_id = r.college_id
  join public.student_profiles s on s.id = i.student_id
  where r.id = p_report_id and s.user_id = auth.uid();
  if v_mode is null then
    raise exception 'Report not found';
  end if;
  if v_mode = 'audio' then
    raise exception 'This was a voice interview';
  end if;
  -- a finished deep review is richer than the pictures, so pictures never overwrite it
  update public.assessment_reports
     set presence_scores = p_scores, presence_overall = p_overall, media_mode = v_mode
   where id = p_report_id and coalesce(presence_scores ->> '_mode', '') <> 'deep';
end;
$function$;
revoke all on function public.attach_presence_scores(uuid, jsonb, integer) from public, anon;
grant execute on function public.attach_presence_scores(uuid, jsonb, integer) to authenticated;

-- Reserves one paid deep review. The row lock stops two open tabs from paying for the same review twice.
create or replace function public.begin_deep_review(p_interview uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r public.interview_recordings;
begin
  select * into r from public.interview_recordings where interview_id = p_interview for update;
  if r.id is null or not app_private.can_access_student(r.student_id, r.college_id) then
    raise exception 'Recording not found';
  end if;
  if not exists (select 1 from public.interview_sessions i where i.id = p_interview and i.media_mode = 'deep') then
    raise exception 'This interview was not taken as Deep & Intense';
  end if;
  if not exists (select 1 from public.assessment_reports a where a.interview_id = p_interview) then
    raise exception 'Generate the interview assessment first';
  end if;
  if r.deep_status = 'done' then
    raise exception 'The deep review is already complete';
  end if;
  if r.deep_status = 'running' and r.deep_started_at > now() - interval '20 minutes' then
    raise exception 'The deep review is already running';
  end if;
  if r.deleted_at is not null or r.expires_at < now() then
    raise exception 'The video has already been deleted, so it can no longer be reviewed';
  end if;
  if r.deep_attempts >= 3 then
    raise exception 'The deep review was tried three times. Ask for technical help';
  end if;
  update public.interview_recordings
     set deep_status = 'running', deep_attempts = deep_attempts + 1, deep_started_at = now(),
         deep_response_id = null, deep_file_id = null, deep_error = null
   where id = r.id;
  return jsonb_build_object('path', r.path, 'mime', r.mime, 'duration', r.duration_seconds);
end;
$function$;

create or replace function public.update_deep_review(
  p_interview uuid, p_status text, p_response_id text default null, p_file_id text default null, p_error text default null,
  p_scores jsonb default null, p_overall integer default null, p_input_tokens integer default null, p_output_tokens integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r public.interview_recordings;
begin
  select * into r from public.interview_recordings where interview_id = p_interview for update;
  if r.id is null or not app_private.can_access_student(r.student_id, r.college_id) then
    raise exception 'Recording not found';
  end if;
  if r.deep_status <> 'running' then
    return; -- another tab already finished it
  end if;
  if p_status not in ('running', 'done', 'failed') then
    raise exception 'Unsupported status';
  end if;
  if p_status = 'done' then
    if p_overall is null or p_overall not between 0 and 100 or p_scores is null then
      raise exception 'A finished review needs its scores';
    end if;
    update public.assessment_reports
       set presence_scores = p_scores, presence_overall = p_overall, media_mode = 'deep'
     where interview_id = p_interview;
  end if;
  update public.interview_recordings
     set deep_status = p_status,
         deep_response_id = coalesce(p_response_id, deep_response_id),
         deep_file_id = coalesce(p_file_id, deep_file_id),
         deep_error = left(p_error, 500),
         deep_input_tokens = coalesce(p_input_tokens, deep_input_tokens),
         deep_output_tokens = coalesce(p_output_tokens, deep_output_tokens)
   where id = r.id;
end;
$function$;
revoke all on function public.begin_deep_review(uuid) from public, anon;
revoke all on function public.update_deep_review(uuid, text, text, text, text, jsonb, integer, integer, integer) from public, anon;
grant execute on function public.begin_deep_review(uuid) to authenticated;
grant execute on function public.update_deep_review(uuid, text, text, text, text, jsonb, integer, integer, integer) to authenticated;

-- ---------------------------------------------------------------- analytics
create or replace function public.get_presence_analytics(p_college_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not exists (
    select 1 from public.college_memberships m
    where m.college_id = p_college_id and m.user_id = auth.uid()
      and m.role in ('college_admin', 'placement_head', 'placement_staff')
  ) then
    raise exception 'Active placement-team membership required';
  end if;

  with scored as (
    select r.presence_overall, r.presence_scores, r.media_mode, s.section, s.specialization, s.batch_id
    from public.assessment_reports r
    join public.interview_sessions i on i.id = r.interview_id and i.college_id = r.college_id
    join public.student_profiles s on s.id = i.student_id and s.college_id = i.college_id
    where r.college_id = p_college_id and r.presence_overall is not null
  ),
  dims as (
    select entry.key as dimension, round(avg((entry.value #>> '{}')::numeric), 1) as average_score
    from scored cross join lateral jsonb_each(scored.presence_scores) as entry(key, value)
    where jsonb_typeof(entry.value) = 'number' and left(entry.key, 1) <> '_'
    group by entry.key
  ),
  phases as (
    select entry.key as phase, round(avg((entry.value #>> '{}')::numeric), 1) as average_score
    from scored cross join lateral jsonb_each(case when jsonb_typeof(scored.presence_scores -> '_phases') = 'object' then scored.presence_scores -> '_phases' else '{}'::jsonb end) as entry(key, value)
    where jsonb_typeof(entry.value) = 'number'
    group by entry.key
  )
  select jsonb_build_object(
    'video_reports', (select count(*) from scored),
    'average', (select round(avg(presence_overall), 1) from scored),
    'dimensions', coalesce((select jsonb_agg(jsonb_build_object('dimension', dimension, 'average_score', average_score) order by average_score) from dims), '[]'::jsonb),
    'phases', coalesce((select jsonb_object_agg(phase, average_score) from phases), '{}'::jsonb),
    'by_mode', coalesce((
      select jsonb_agg(jsonb_build_object('mode', media_mode, 'count', c, 'average_score', avg_score) order by c desc)
      from (select media_mode, count(*) as c, round(avg(presence_overall), 1) as avg_score from scored group by media_mode) t), '[]'::jsonb),
    'by_section', coalesce((
      select jsonb_agg(jsonb_build_object('label', coalesce(nullif(trim(section), ''), 'Not set'), 'count', c, 'average_score', avg_score) order by coalesce(nullif(trim(section), ''), 'Not set'))
      from (select section, count(*) as c, round(avg(presence_overall), 1) as avg_score from scored group by section) t), '[]'::jsonb),
    'by_domain', coalesce((
      select jsonb_agg(jsonb_build_object('label', coalesce(nullif(trim(specialization), ''), 'Not specified'), 'count', c, 'average_score', avg_score) order by avg_score)
      from (select specialization, count(*) as c, round(avg(presence_overall), 1) as avg_score from scored group by specialization) t), '[]'::jsonb),
    'by_batch', coalesce((
      select jsonb_agg(jsonb_build_object('label', coalesce(b.name, 'Unassigned'), 'count', t.c, 'average_score', t.avg_score) order by t.avg_score)
      from (select batch_id, count(*) as c, round(avg(presence_overall), 1) as avg_score from scored group by batch_id) t
      left join public.college_batches b on b.id = t.batch_id and b.college_id = p_college_id), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$function$;
revoke all on function public.get_presence_analytics(uuid) from public, anon;
grant execute on function public.get_presence_analytics(uuid) to authenticated;

-- ---------------------------------------------------------------- 15-day cleanup
create table if not exists app_private.video_cleanup (
  only_row boolean primary key default true check (only_row),
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  last_run_at timestamptz,
  last_waiting integer
);
insert into app_private.video_cleanup default values on conflict do nothing;
revoke all on app_private.video_cleanup from public, anon, authenticated;

-- Called before and after the files are removed: it marks what is really gone and returns what is still waiting.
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
  update app_private.video_cleanup set last_run_at = now(), last_waiting = coalesce(array_length(v_paths, 1), 0);
  return v_paths;
end;
$function$;
revoke all on function public.expired_interview_videos(text) from public;
grant execute on function public.expired_interview_videos(text) to anon, authenticated;

-- 02:10 IST every day. This is separate from the job-search schedule, which stays paused.
select cron.schedule(
  'interviewiq_video_cleanup',
  '40 20 * * *',
  $$select net.http_get(
      url := 'https://interviewiq.worldofopportunities.in/api/interviews/recordings/cleanup?secret=' || c.secret,
      timeout_milliseconds := 60000)
    from app_private.video_cleanup c$$
);
