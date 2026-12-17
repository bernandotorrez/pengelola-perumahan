-- Migration 20261225010100: the AI proof check also compares the receipt's recipient with the account the
-- resident was told to pay into. The worker needs that account, so claim_proof_checks returns it (the return
-- type changes, hence drop + create).
drop function public.claim_proof_checks(integer);

create function public.claim_proof_checks(p_limit integer default 5)
returns table (
  check_id uuid,
  estate_id uuid,
  payment_id uuid,
  amount bigint,
  proof_path text,
  model text,
  api_key text,
  attempts smallint,
  dest_name text,
  dest_bank text,
  dest_account_number text,
  dest_account_holder text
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
  v_dest public.cash_accounts;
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

    -- The account the resident was told to pay into; the worker compares it with the recipient on the receipt.
    select * into v_dest from public.cash_accounts a where a.id = v_pay.cash_account_id and a.estate_id = v_row.eid;

    check_id := v_row.cid;
    estate_id := v_row.eid;
    payment_id := v_row.pid;
    amount := v_pay.amount;
    proof_path := v_pay.proof_paths[1];
    model := v_settings.model;
    api_key := v_key;
    attempts := v_attempts;
    dest_name := v_dest.name;
    dest_bank := v_dest.bank_name;
    dest_account_number := v_dest.account_number;
    dest_account_holder := v_dest.account_holder;
    return next;
  end loop;
end;
$$;
revoke execute on function public.claim_proof_checks(integer) from public, anon, authenticated;
grant execute on function public.claim_proof_checks(integer) to service_role;
