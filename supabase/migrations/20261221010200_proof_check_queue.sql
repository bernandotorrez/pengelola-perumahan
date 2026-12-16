-- Migration 20261221010200: queue for AI payment proof checks
-- (docs/superpowers/specs/2026-12-16-cek-bukti-transfer-ai-design.md §5)

-- A new transfer payment joins the queue when the estate has the feature on and a key stored.
-- Queueing must never get in the way of the resident's payment, so every failure is only logged.
create or replace function private.enqueue_proof_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    if exists (
         select 1 from public.ai_check_settings s
         where s.estate_id = new.estate_id and s.enabled
       )
       and private.ai_check_api_key(new.estate_id) is not null then
      if lower(coalesce(new.proof_paths[1], '')) like '%.pdf' then
        insert into public.payment_proof_checks (estate_id, payment_id, status, reason, checked_at)
        values (new.estate_id, new.id, 'skipped', 'Bukti PDF tidak dicek AI', now());
      else
        insert into public.payment_proof_checks (estate_id, payment_id)
        values (new.estate_id, new.id);
      end if;
    end if;
  exception when others then
    perform private.log_estate_job_failure('proof_check_enqueue', new.estate_id, sqlerrm);
  end;
  return new;
end;
$$;
revoke execute on function private.enqueue_proof_check() from public, anon, authenticated;

create trigger enqueue_proof_check after insert on public.payments
  for each row when (new.method = 'transfer' and new.status = 'pending')
  execute function private.enqueue_proof_check();

-- Every minute: when a check is due, wake the Edge Function (same pattern as push dispatch).
create or replace function private.request_proof_check_dispatch()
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
    select 1 from public.payment_proof_checks c
    where (c.status = 'queued' and c.next_attempt_at <= now())
       or (c.status = 'running' and c.locked_at < now() - interval '5 minutes')
  ) then
    return false;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'supabase_project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'internal_function_secret';
  if nullif(v_url, '') is null or nullif(v_secret, '') is null then
    perform private.log_estate_job_failure(
      'proof_check_dispatch', null,
      'vault_not_configured: supabase_project_url and internal_function_secret must be set in the Vault'
    );
    return false;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/verify-payment-proofs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-secret', v_secret),
    body := '{}'::jsonb
  );
  return true;
end;
$$;
revoke execute on function private.request_proof_check_dispatch() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('proof_check_dispatch', '* * * * *', 'select private.request_proof_check_dispatch()');
  end if;
end $$;

-- One row per AI call (every claim), so the daily limit counts what is paid for: re-checks and retries included.
create table private.proof_check_claims (
  id bigint generated always as identity primary key,
  estate_id uuid not null,
  claimed_at timestamptz not null default now()
);
create index proof_check_claims_estate_idx on private.proof_check_claims (estate_id, claimed_at);
revoke all on table private.proof_check_claims from public, anon, authenticated;

-- Worker side: claim due checks (service role only).
create or replace function public.claim_proof_checks(p_limit integer default 5)
returns table (
  check_id uuid,
  estate_id uuid,
  payment_id uuid,
  amount bigint,
  proof_path text,
  model text,
  api_key text,
  attempts smallint
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_row record;
  v_pay public.payments;
  v_settings public.ai_check_settings;
  v_key text;
  v_today integer;
  v_attempts smallint;
begin
  delete from private.proof_check_claims where claimed_at < now() - interval '7 days';

  for v_row in
    select c.id as cid, c.estate_id as eid, c.payment_id as pid, c.status as cstatus, c.attempts as catt
    from public.payment_proof_checks c
    where (c.status = 'queued' and c.next_attempt_at <= now())
       or (c.status = 'running' and c.locked_at < now() - interval '5 minutes')
    order by c.next_attempt_at
    limit least(greatest(coalesce(p_limit, 5), 1), 5)
    for update skip locked
  loop
    -- A check that was claimed on its last attempt and never finished (the worker was killed) is given
    -- up instead of being reclaimed, and paid for, every five minutes.
    if v_row.cstatus = 'running' and v_row.catt >= 3 then
      update public.payment_proof_checks c
      set status = 'failed', reason = 'Pengecekan terhenti sebelum selesai (percobaan habis)',
          checked_at = now(), locked_at = null
      where c.id = v_row.cid;
      continue;
    end if;

    select * into v_pay from public.payments p where p.id = v_row.pid;
    if v_pay.status is distinct from 'pending' then
      update public.payment_proof_checks c
      set status = 'skipped', reason = 'Pembayaran sudah diproses', checked_at = now(), locked_at = null
      where c.id = v_row.cid;
      continue;
    end if;

    select * into v_settings from public.ai_check_settings s where s.estate_id = v_row.eid;
    v_key := private.ai_check_api_key(v_row.eid);
    if not coalesce(v_settings.enabled, false) or v_key is null then
      update public.payment_proof_checks c
      set status = 'skipped', reason = 'Pengecekan AI dimatikan', checked_at = now(), locked_at = null
      where c.id = v_row.cid;
      continue;
    end if;

    -- Serialise per estate so two workers cannot both pass the limit at 299.
    perform pg_advisory_xact_lock(hashtextextended('proof_claim:' || v_row.eid::text, 0));
    select count(*) into v_today
    from private.proof_check_claims k
    where k.estate_id = v_row.eid and k.claimed_at >= now() - interval '1 day';
    if v_today >= 300 then
      update public.payment_proof_checks c
      set status = 'skipped', reason = 'Batas harian pengecekan AI tercapai', checked_at = now(), locked_at = null
      where c.id = v_row.cid;
      continue;
    end if;

    update public.payment_proof_checks c
    set status = 'running', locked_at = now(), attempts = c.attempts + 1, model = v_settings.model
    where c.id = v_row.cid
    returning c.attempts into v_attempts;
    insert into private.proof_check_claims (estate_id) values (v_row.eid);

    check_id := v_row.cid;
    estate_id := v_row.eid;
    payment_id := v_row.pid;
    amount := v_pay.amount;
    proof_path := v_pay.proof_paths[1];
    model := v_settings.model;
    api_key := v_key;
    attempts := v_attempts;
    return next;
  end loop;
end;
$$;
revoke execute on function public.claim_proof_checks(integer) from public, anon, authenticated;
grant execute on function public.claim_proof_checks(integer) to service_role;

create or replace function public.complete_proof_check(
  p_id uuid,
  p_status text,
  p_result jsonb,
  p_reason text,
  p_usage jsonb,
  p_retry_in_minutes integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.payment_proof_checks;
begin
  if p_status is null or p_status not in ('valid', 'review', 'failed', 'skipped', 'retry') then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if p_result is not null and char_length(p_result::text) > 4000 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_row from public.payment_proof_checks where id = p_id and status = 'running' for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if p_status = 'retry' then
    update public.payment_proof_checks
    set status = 'queued',
        next_attempt_at = now() + greatest(coalesce(p_retry_in_minutes, 1), 1) * interval '1 minute',
        reason = left(p_reason, 300),
        locked_at = null
    where id = p_id;
  else
    update public.payment_proof_checks
    set status = p_status,
        result = p_result,
        reason = left(p_reason, 300),
        usage = p_usage,
        checked_at = now(),
        locked_at = null
    where id = p_id;

    if p_status = 'failed' and p_reason like 'Kunci API ditolak%' then
      perform private.log_estate_job_failure(
        'proof_check_ai_key', v_row.estate_id, 'ai_key_rejected: the stored ai.sumopod.com key was refused'
      );
    end if;
  end if;
end;
$$;
revoke execute on function public.complete_proof_check(uuid, text, jsonb, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.complete_proof_check(uuid, text, jsonb, text, jsonb, integer) to service_role;

-- Treasurer: run the check again for a payment that is still pending.
create or replace function public.request_proof_recheck(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_pay public.payments;
  v_current text;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_pay from public.payments where id = p_payment_id and estate_id = v_estate_id and status = 'pending';
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.ai_check_settings s where s.estate_id = v_estate_id and s.enabled)
     or private.ai_check_api_key(v_estate_id) is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select status into v_current from public.payment_proof_checks where payment_id = p_payment_id for update;
  if v_current in ('queued', 'running') then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  insert into public.payment_proof_checks (estate_id, payment_id)
  values (v_estate_id, p_payment_id)
  on conflict (payment_id) do update
    set status = 'queued', attempts = 0, next_attempt_at = now(), locked_at = null,
        reason = null, result = null, usage = null, checked_at = null;
end;
$$;
revoke execute on function public.request_proof_recheck(uuid) from public, anon;
grant execute on function public.request_proof_recheck(uuid) to authenticated;
