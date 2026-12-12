-- Migration 20261214010400: rate limit on the personal-data export (T4.07)
-- At most 5 exports per user per hour. The count comes from audit_logs ('account.export' rows already written by
-- the export itself), so no counter table is needed. The original body (20261213030100) is kept untouched: it
-- moves to the private schema and a thin public wrapper checks the limit and appends the login-device list.

alter function public.export_my_data() set schema private;
alter function private.export_my_data() rename to export_my_data_core;
revoke all on function private.export_my_data_core() from public, anon, authenticated;

create function public.export_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_recent integer;
  v_oldest timestamptz;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'errors.forbidden' using errcode = '42501';
  end if;

  -- Serialise per user so two parallel requests cannot both slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended('export_my_data:' || v_uid::text, 0));

  select count(*), min(a.created_at) into v_recent, v_oldest
  from public.audit_logs a
  where a.actor_id = v_uid and a.action = 'account.export' and a.created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    -- detail = seconds until the oldest counted export leaves the window (used for Retry-After)
    raise exception 'privacy_tools.export_rate_limited' using errcode = 'P0001',
      detail = greatest(ceil(extract(epoch from (v_oldest + interval '1 hour' - now()))), 1)::integer::text;
  end if;

  v_result := private.export_my_data_core();

  return v_result || jsonb_build_object(
    'login_devices', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'device', d.label, 'first_seen_at', d.first_seen_at, 'last_seen_at', d.last_seen_at
      ) order by d.first_seen_at), '[]'::jsonb)
      from private.login_devices d where d.user_id = v_uid
    )
  );
end;
$$;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
