revoke insert, update on public.visitor_watchlist from authenticated;
grant insert (estate_id, name, vehicle_plate, reason, is_active) on public.visitor_watchlist to authenticated;
grant update (name, vehicle_plate, reason, is_active) on public.visitor_watchlist to authenticated;

create table private.retired_visitor_photos (
  estate_id uuid not null references public.estates(id),
  object_path text primary key check (private.is_visitor_photo(object_path)),
  queued_at timestamptz not null default now(),
  check (split_part(object_path, '/', 1) = estate_id::text)
);
revoke all on private.retired_visitor_photos from public, anon, authenticated;

create function private.visitor_photo_is_retired(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.retired_visitor_photos
    where estate_id = private.estate_id() and object_path = p_path)
$$;
revoke all on function private.visitor_photo_is_retired(text) from public, anon, authenticated;
grant execute on function private.visitor_photo_is_retired(text) to authenticated;

alter policy visitor_photo_read on storage.objects
  using (
    bucket_id = 'security-attendance' and split_part(name, '/', 1) = (select private.estate_id())::text
    and private.is_visitor_photo(name) and not private.visitor_photo_is_retired(name)
    and (
      (owner_id = (select auth.uid())::text and (select private.has_role_fresh('security')))
      or ((select private.aal2()) and (
        (select private.has_role_fresh('koordinator_security')) or (select private.has_role_fresh('super_admin'))
      ))
    )
  );

create function private.anonymize_visitor_logs(p_at timestamptz default now())
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid;
  v_count integer := 0;
  v_updated integer;
  v_cutoff timestamptz := p_at - interval '12 months';
begin
  for v_estate in select id from public.estates loop
    with expired as (
      select id, estate_id, photo_path from public.visitor_logs
      where estate_id = v_estate and created_at < v_cutoff and anonymized_at is null
      for update
    ), queued as (
      insert into private.retired_visitor_photos (estate_id, object_path)
      select distinct e.estate_id, e.photo_path from expired e
      where private.is_visitor_photo(e.photo_path) and split_part(e.photo_path, '/', 1) = e.estate_id::text
        and not exists (
          select 1 from public.visitor_logs as newer
          where newer.estate_id = e.estate_id and newer.photo_path = e.photo_path and newer.created_at >= v_cutoff
        )
      on conflict (object_path) do nothing
    )
    update public.visitor_logs l
    set visitor_name = null, visitor_phone = null, vehicle_plate = null,
      purpose = null, notes = null, photo_path = null, watchlist_id = null, anonymized_at = p_at
    from expired e where e.id = l.id and e.estate_id = l.estate_id;
    get diagnostics v_updated = row_count;
    v_count := v_count + v_updated;

    update public.visitor_passes
    set visitor_name = 'Tamu', visitor_phone = null, vehicle_plate = null, purpose = null,
      status = case when status = 'active' then 'expired'::public.visitor_pass_status else status end
    where estate_id = v_estate and valid_until < v_cutoff and (
      visitor_name <> 'Tamu' or visitor_phone is not null or vehicle_plate is not null
      or purpose is not null or status = 'active'
    );

    delete from public.notifications
    where estate_id = v_estate and category = 'visitor' and created_at < p_at - interval '6 months';
  end loop;
  return v_count;
end;
$$;

create function public.list_retired_visitor_photos()
returns table (object_path text)
language sql stable security definer set search_path = ''
as $$
  select q.object_path from private.retired_visitor_photos q order by queued_at, q.object_path limit 100
$$;

create function public.finish_retired_visitor_photos(p_paths text[])
returns void
language sql security definer set search_path = ''
as $$
  delete from private.retired_visitor_photos where object_path = any(p_paths)
$$;

create function private.request_visitor_photo_retention()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from private.retired_visitor_photos) then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'supabase_project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'internal_function_secret';
  if nullif(v_url, '') is null or nullif(v_secret, '') is null then return; end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/visitor-retention',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-secret', v_secret),
    body := '{}'::jsonb
  );
end;
$$;

revoke all on function private.anonymize_visitor_logs(timestamptz), private.request_visitor_photo_retention(),
  public.list_retired_visitor_photos(), public.finish_retired_visitor_photos(text[]) from public, anon, authenticated;
grant execute on function public.list_retired_visitor_photos(), public.finish_retired_visitor_photos(text[]) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('visitor_data_retention', '30 20 1 * *', 'select private.anonymize_visitor_logs()');
    perform cron.schedule('visitor_photo_retention', '45 20 * * *', 'select private.request_visitor_photo_retention()');
  end if;
end;
$$;
