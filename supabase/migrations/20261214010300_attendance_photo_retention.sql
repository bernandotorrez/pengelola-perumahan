-- Migration 20261214010300: 6-month retention of security attendance photos (T4.07)
-- docs/04 §22. Same pattern as visitor photos (20261211001000): a daily job nulls the photo paths of old shifts
-- and queues the Storage objects; the Edge Function attendance-retention deletes them with the Storage API
-- (Storage objects cannot be removed with SQL) and acknowledges the queue.

create function private.is_attendance_photo(p_path text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp)$'
$$;
revoke all on function private.is_attendance_photo(text) from public, anon;
grant execute on function private.is_attendance_photo(text) to authenticated;

create table private.retired_attendance_photos (
  estate_id uuid not null references public.estates(id),
  object_path text primary key check (private.is_attendance_photo(object_path)),
  queued_at timestamptz not null default now(),
  check (split_part(object_path, '/', 1) = estate_id::text)
);
alter table private.retired_attendance_photos enable row level security;
revoke all on private.retired_attendance_photos from public, anon, authenticated;

-- A queued photo is no longer readable, even before the Edge Function removes the object.
create function private.attendance_photo_is_retired(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.retired_attendance_photos
    where estate_id = private.estate_id() and object_path = p_path)
$$;
revoke all on function private.attendance_photo_is_retired(text) from public, anon, authenticated;
grant execute on function private.attendance_photo_is_retired(text) to authenticated;

alter policy security_attendance_select on storage.objects
  using (
    bucket_id = 'security-attendance'
    and private.security_attendance_photo_allowed(name, false)
    and not private.attendance_photo_is_retired(name)
  );

create function private.retire_attendance_photos(p_at timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_queued integer;
begin
  insert into public.job_runs (job_name, status) values ('attendance_photo_retention', 'running')
  returning id into v_run_id;

  with expired as (
    select s.id, s.estate_id, s.check_in_photo_path, s.check_out_photo_path
    from public.security_shifts s
    where s.end_at < p_at - interval '6 months'
      and (s.check_in_photo_path is not null or s.check_out_photo_path is not null)
    for update
  ), queued as (
    insert into private.retired_attendance_photos (estate_id, object_path)
    select distinct e.estate_id, p.path
    from expired e
    cross join lateral (values (e.check_in_photo_path), (e.check_out_photo_path)) as p(path)
    where p.path is not null and private.is_attendance_photo(p.path)
      and split_part(p.path, '/', 1) = e.estate_id::text
    on conflict (object_path) do nothing
    returning 1
  ), cleared as (
    update public.security_shifts s
    set check_in_photo_path = null, check_out_photo_path = null
    from expired e
    where e.id = s.id and e.estate_id = s.estate_id
    returning s.id
  )
  select (select count(*) from queued) into v_queued;

  update public.job_runs set finished_at = now(), status = 'success', rows_affected = v_queued
  where id = v_run_id;
  return v_queued;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;

create function public.list_retired_attendance_photos()
returns table (object_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select q.object_path from private.retired_attendance_photos q order by q.queued_at, q.object_path limit 100
$$;

create function public.finish_retired_attendance_photos(p_paths text[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.retired_attendance_photos where object_path = any(p_paths)
$$;

create function private.request_attendance_photo_retention()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from private.retired_attendance_photos) then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'supabase_project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'internal_function_secret';
  if nullif(v_url, '') is null or nullif(v_secret, '') is null then return; end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/attendance-retention',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-secret', v_secret),
    body := '{}'::jsonb
  );
end;
$$;

revoke all on function private.retire_attendance_photos(timestamptz), private.request_attendance_photo_retention(),
  public.list_retired_attendance_photos(), public.finish_retired_attendance_photos(text[])
  from public, anon, authenticated;
grant execute on function public.list_retired_attendance_photos(), public.finish_retired_attendance_photos(text[])
  to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('attendance_photo_retirement', '15 20 * * *', 'select private.retire_attendance_photos()');
    perform cron.schedule('attendance_photo_retention', '50 20 * * *', 'select private.request_attendance_photo_retention()');
  end if;
end;
$$;
