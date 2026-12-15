-- Two guards for the push dispatcher.
--
-- 1. Stale alarms. A queued emergency alarm that was not delivered when it mattered (the dispatcher was
--    down, the Vault empty, a crash) used to be pushed whenever delivery came back, so phones rang for an
--    emergency that was cancelled or long over. Alarm notifications (panic notifications that carry a
--    `stage`) are now marked as skipped when their emergency is no longer open or they are older than ten
--    minutes. Cancel and close notes carry no stage and are untouched, as is every other category.
--
-- 2. Silent configuration failure. With no `supabase_project_url` / `internal_function_secret` in the Vault
--    the dispatcher returned false and nothing was ever delivered or logged. It now records a failed
--    `push_dispatch` job (deduplicated by log_estate_job_failure) so the problem shows up in the job log.

create or replace function private.request_push_dispatch()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  update public.notifications n
  set push_sent_at = now(), push_error = 'skipped_stale'
  where n.push_requested and n.push_sent_at is null
    and n.category = 'panic' and n.data ->> 'stage' is not null
    and (
      n.created_at < now() - interval '10 minutes'
      or not exists (
        select 1 from public.panic_events e
        where e.estate_id = n.estate_id
          and e.id::text = n.data ->> 'event_id'
          and e.status in ('active', 'acknowledged')
      )
    );

  if not exists (
    select 1 from public.notifications where push_requested and push_sent_at is null
  ) then
    return false;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'supabase_project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'internal_function_secret';
  if nullif(v_url, '') is null or nullif(v_secret, '') is null then
    perform private.log_estate_job_failure(
      'push_dispatch', null,
      'vault_not_configured: supabase_project_url and internal_function_secret must be set in the Vault'
    );
    return false;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-secret', v_secret),
    body := '{}'::jsonb
  );
  return true;
end;
$$;

revoke all on function private.request_push_dispatch() from public, anon, authenticated;
