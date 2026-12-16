begin;
set search_path = public, extensions;
select plan(46);

-- super_admin ...101, ketua_rw ...102, bendahara ...106, warga C-12 ...111; estate kir2.
create function pg_temp.mkpay(
  p_path text default 'e/u/p/proof.jpg',
  p_method public.payment_method default 'transfer',
  p_amount bigint default 150000
)
returns uuid
language plpgsql
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into public.payments (id, estate_id, unit_id, method, amount, proof_paths, status)
  values (
    v_id, '00000000-0000-0000-0000-000000000001', current_setting('test.unit')::uuid, p_method, p_amount,
    case when p_method = 'transfer' then array[p_path] else '{}'::text[] end, 'pending'
  );
  return v_id;
end;
$$;

create function pg_temp.claim()
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public.claim_proof_checks(5) c;
$$;

do $$
begin
  perform set_config('test.estate', '00000000-0000-0000-0000-000000000001', true);
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.unit', (select id::text from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'), true);
  delete from vault.secrets where name in ('supabase_project_url', 'internal_function_secret');
end $$;

-- Dispatcher with nothing to do, and the schedule
select is(private.request_proof_check_dispatch(), false, 'no queued checks means no dispatch');
select is((select count(*)::int from cron.job where jobname = 'proof_check_dispatch'), 1, 'the dispatcher is scheduled every minute');

-- Feature off: no queue rows
select pg_temp.mkpay() as pay_off \gset
select is((select count(*)::int from public.payment_proof_checks where payment_id = :'pay_off'), 0, 'nothing is queued while the feature is off');

-- Switch the feature on
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_ai_check_settings(true, 'gemini/gemini-3.1-flash-lite', 'sk-test-abcdefgh1234') is null as ok \gset
select tests.clear_auth();

select pg_temp.mkpay() as pay_a \gset
select is((select status from public.payment_proof_checks where payment_id = :'pay_a'), 'queued', 'a new transfer payment is queued');

select pg_temp.mkpay('e/u/p/proof.PDF') as pay_pdf \gset
select is(
  (select status || '/' || reason from public.payment_proof_checks where payment_id = :'pay_pdf'),
  'skipped/Bukti PDF tidak dicek AI',
  'a PDF proof is skipped with a reason'
);

select pg_temp.mkpay('', 'cash') as pay_cash \gset
select is((select count(*)::int from public.payment_proof_checks where payment_id = :'pay_cash'), 0, 'cash payments are not queued');

-- A failing enqueue never fails the payment
alter table public.payment_proof_checks add constraint zz_force_fail check (false) not valid;
select pg_temp.mkpay() as pay_fail \gset
select is((select count(*)::int from public.payments where id = :'pay_fail'), 1, 'the payment is saved even when queueing fails');
select ok(
  exists (select 1 from public.job_runs where job_name = 'proof_check_enqueue' and status = 'failed')
  and not exists (select 1 from public.payment_proof_checks where payment_id = :'pay_fail'),
  'the failure is logged and no half-made queue row is left'
);
alter table public.payment_proof_checks drop constraint zz_force_fail;

-- Without a key nothing is queued
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_ai_check_settings(false, 'gemini/gemini-3.1-flash-lite', '') is null as ok \gset
select tests.clear_auth();
select pg_temp.mkpay() as pay_nokey \gset
select is((select count(*)::int from public.payment_proof_checks where payment_id = :'pay_nokey'), 0, 'nothing is queued without a key');
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_ai_check_settings(true, 'gemini/gemini-3.1-flash-lite', 'sk-test-abcdefgh1234') is null as ok \gset
select tests.clear_auth();

-- Who may call the worker functions
select ok(not has_function_privilege('authenticated', 'public.claim_proof_checks(integer)', 'execute'), 'signed-in users cannot claim checks');
select ok(not has_function_privilege('authenticated', 'public.complete_proof_check(uuid, text, jsonb, text, jsonb, integer)', 'execute'), 'signed-in users cannot complete checks');
select ok(has_function_privilege('service_role', 'public.claim_proof_checks(integer)', 'execute'), 'the service role can claim checks');

-- Claiming
set local role service_role;
select set_config('test.claimed', pg_temp.claim()::text, true);
reset role;
select is(jsonb_array_length(current_setting('test.claimed')::jsonb), 1, 'one queued check is claimed (the PDF is already skipped)');
select is(current_setting('test.claimed')::jsonb -> 0 ->> 'api_key', 'sk-test-abcdefgh1234', 'the claim carries the estate key');
select is((current_setting('test.claimed')::jsonb -> 0 ->> 'amount')::bigint, 150000::bigint, 'the claim carries the amount the resident submitted');
select is((current_setting('test.claimed')::jsonb -> 0 ->> 'attempts')::int, 1, 'claiming counts an attempt');
select is((select status from public.payment_proof_checks where payment_id = :'pay_a'), 'running', 'the claimed check is running');
select is((select count(*)::int from private.proof_check_claims where estate_id = current_setting('test.estate')::uuid), 1, 'every claim is recorded as one AI call');
set local role service_role;
select is(jsonb_array_length(pg_temp.claim()), 0, 'a running check is not claimed twice');
reset role;

-- A stuck check is picked up again
update public.payment_proof_checks set locked_at = now() - interval '6 minutes' where payment_id = :'pay_a';
set local role service_role;
select set_config('test.claimed', pg_temp.claim()::text, true);
reset role;
select is((current_setting('test.claimed')::jsonb -> 0 ->> 'attempts')::int, 2, 'a stuck check is claimed again with one more attempt');

-- Completing (the model is the one used when the check was claimed, even if the setting changes meanwhile)
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_ai_check_settings(true, 'other/model', null) is null as ok \gset
select tests.clear_auth();
select current_setting('test.claimed')::jsonb -> 0 ->> 'check_id' as check_a \gset
set local role service_role;
select lives_ok(
  format($$ select public.complete_proof_check(%L, 'valid', '{"amount":150000}', null, '{"total_tokens":10}', null) $$, :'check_a'),
  'the worker stores a valid result'
);
select throws_ok(
  format($$ select public.complete_proof_check(%L, 'ok', null, null, null, null) $$, :'check_a'),
  'P0001', 'common.invalid_input', 'an unknown status is rejected'
);
select throws_ok(
  format($$ select public.complete_proof_check(%L, 'valid', null, null, null, null) $$, :'check_a'),
  'P0001', 'common.not_found', 'a check that is no longer running cannot be completed again'
);
reset role;
select ok(
  (select status = 'valid' and checked_at is not null and locked_at is null and usage ->> 'total_tokens' = '10'
   from public.payment_proof_checks where payment_id = :'pay_a'),
  'the result is stored with its time and usage'
);
select is(
  (select model from public.payment_proof_checks where payment_id = :'pay_a'),
  'gemini/gemini-3.1-flash-lite',
  'the stored model is the one used at claim time'
);
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_ai_check_settings(true, 'gemini/gemini-3.1-flash-lite', null) is null as ok \gset
select tests.clear_auth();

-- Retry with delay
select pg_temp.mkpay() as pay_r \gset
set local role service_role;
select set_config('test.claimed', pg_temp.claim()::text, true);
reset role;
select current_setting('test.claimed')::jsonb -> 0 ->> 'check_id' as check_r \gset
set local role service_role;
select public.complete_proof_check(:'check_r', 'retry', null, 'AI timeout', null, 3) is null as ok \gset
reset role;
select ok(
  (select status = 'queued' and next_attempt_at > now() + interval '2 minutes' and locked_at is null
   from public.payment_proof_checks where payment_id = :'pay_r'),
  'a retry goes back to the queue with a delay'
);
set local role service_role;
select is(jsonb_array_length(pg_temp.claim()), 0, 'a delayed check is not claimed early');
reset role;
update public.payment_proof_checks set next_attempt_at = now() where payment_id = :'pay_r';
set local role service_role;
select is(jsonb_array_length(pg_temp.claim()), 1, 'a delayed check is claimed once it is due');
reset role;

-- A check that keeps getting stuck is given up after the last attempt instead of being paid for forever
select pg_temp.mkpay() as pay_s \gset
set local role service_role;
select jsonb_array_length(pg_temp.claim()) as n \gset
reset role;
update public.payment_proof_checks set attempts = 3, locked_at = now() - interval '6 minutes' where payment_id = :'pay_s';
set local role service_role;
select is(jsonb_array_length(pg_temp.claim()), 0, 'a stuck check on its last attempt is not claimed again');
reset role;
select is(
  (select status || '/' || reason from public.payment_proof_checks where payment_id = :'pay_s'),
  'failed/Pengecekan terhenti sebelum selesai (percobaan habis)',
  'it is marked as failed with a reason'
);

-- A rejected key is visible in the job log, not only as red badges
select pg_temp.mkpay() as pay_k \gset
set local role service_role;
select set_config('test.claimed', pg_temp.claim()::text, true);
reset role;
select current_setting('test.claimed')::jsonb -> 0 ->> 'check_id' as check_k \gset
set local role service_role;
select public.complete_proof_check(:'check_k', 'failed', null, 'Kunci API ditolak oleh ai.sumopod.com', null, null) is null as ok \gset
reset role;
select ok(
  exists (select 1 from public.job_runs where job_name = 'proof_check_ai_key' and status = 'failed'),
  'a rejected API key is recorded as a failed job'
);

-- Skips decided at claim time
select pg_temp.mkpay() as pay_c \gset
update public.payments set status = 'cancelled' where id = :'pay_c';
set local role service_role;
select is(jsonb_array_length(pg_temp.claim()), 0, 'a payment that is no longer pending is not claimed');
reset role;
select is(
  (select status || '/' || reason from public.payment_proof_checks where payment_id = :'pay_c'),
  'skipped/Pembayaran sudah diproses',
  'it is marked as skipped with a reason'
);

select pg_temp.mkpay() as pay_d \gset
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_ai_check_settings(false, 'gemini/gemini-3.1-flash-lite', null) is null as ok \gset
select tests.clear_auth();
set local role service_role;
select is(jsonb_array_length(pg_temp.claim()), 0, 'nothing is claimed while the feature is off');
reset role;
select is(
  (select status || '/' || reason from public.payment_proof_checks where payment_id = :'pay_d'),
  'skipped/Pengecekan AI dimatikan',
  'checks queued before switching off are skipped'
);
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_ai_check_settings(true, 'gemini/gemini-3.1-flash-lite', null) is null as ok \gset
select tests.clear_auth();

-- Daily limit
insert into private.proof_check_claims (estate_id, claimed_at)
select '00000000-0000-0000-0000-000000000001', now() from generate_series(1, 300);
select pg_temp.mkpay() as pay_l \gset
set local role service_role;
select is(jsonb_array_length(pg_temp.claim()), 0, 'the daily limit stops further checks');
reset role;
select is(
  (select status || '/' || reason from public.payment_proof_checks where payment_id = :'pay_l'),
  'skipped/Batas harian pengecekan AI tercapai',
  'it is marked as skipped with the limit as the reason'
);

-- Re-check
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select lives_ok(format($$ select public.request_proof_recheck(%L) $$, :'pay_a'), 'bendahara can ask for a re-check');
select is(
  (select status || '/' || attempts::text from public.payment_proof_checks where payment_id = :'pay_a'),
  'queued/0',
  'the re-check goes back to the queue with fresh attempts'
);
select throws_ok(
  format($$ select public.request_proof_recheck(%L) $$, :'pay_a'),
  'P0001', 'common.invalid_input', 'a check that is already queued cannot be queued again'
);
select throws_ok(
  format($$ select public.request_proof_recheck(%L) $$, gen_random_uuid()),
  'P0001', 'common.not_found', 'an unknown payment is rejected'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal2');
select throws_ok(
  format($$ select public.request_proof_recheck(%L) $$, :'pay_a'),
  '42501', 'finance.insufficient_permission', 'a resident cannot ask for a re-check'
);
select tests.clear_auth();

select is(
  (select count(*)::int from public.audit_logs where table_name = 'payment_proof_checks'),
  0,
  'what the AI read is not copied into the audit log'
);

-- Dispatcher: configuration problems are logged, a configured one calls the function
select is(private.request_proof_check_dispatch(), false, 'queued checks with an empty Vault send nothing');
select ok(
  exists (select 1 from public.job_runs where job_name = 'proof_check_dispatch' and status = 'failed' and error like 'vault_not_configured%'),
  'an empty Vault is logged as a failed job'
);
select vault.create_secret('https://example.supabase.co', 'supabase_project_url') is not null as ok \gset
select vault.create_secret('internal-secret-value', 'internal_function_secret') is not null as ok \gset
select is(private.request_proof_check_dispatch(), true, 'queued checks with a configured Vault trigger the function');

select * from finish();
rollback;
