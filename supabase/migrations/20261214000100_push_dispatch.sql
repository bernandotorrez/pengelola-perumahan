-- T2.03: deliver queued push notifications. A cron job asks the send-push Edge Function to
-- process notifications that requested a push and have not been sent yet. It does nothing
-- unless the Vault holds supabase_project_url and internal_function_secret, so local and
-- unconfigured environments stay quiet.

create index if not exists notifications_push_pending_idx
  on public.notifications (created_at)
  where push_requested and push_sent_at is null;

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
  if not exists (
    select 1 from public.notifications where push_requested and push_sent_at is null
  ) then
    return false;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'supabase_project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'internal_function_secret';
  if nullif(v_url, '') is null or nullif(v_secret, '') is null then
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

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('push_dispatch', '* * * * *', 'select private.request_push_dispatch()');
  end if;
end;
$$;
