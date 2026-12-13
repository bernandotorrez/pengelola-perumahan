begin;
set search_path = public, extensions;
select plan(32);

-- Three fictional estates: 1 = fails on purpose, 2 = healthy, 3 = inactive. World rows hold their ids. -----------
create temp table world (
  n int primary key, estate uuid, rt uuid, block uuid, unit uuid, admin_id uuid, sek_id uuid, warga_id uuid
);
create function pg_temp.mk_estate(p_n int, p_active boolean default true, p_tz text default 'Asia/Jakarta') returns void
language plpgsql as $$
declare
  v_estate uuid := ('81000000-0000-4000-8000-00000000000' || p_n)::uuid;
  v_rt uuid := gen_random_uuid();
  v_block uuid := gen_random_uuid();
  v_unit uuid := gen_random_uuid();
  v_admin uuid; v_sek uuid; v_warga uuid;
begin
  insert into public.estates (id, name, slug, short_code, timezone, is_active)
  values (v_estate, 'Estate Cron ' || p_n, 'cron-81-' || p_n, 'CRN8' || p_n, p_tz, p_active);
  insert into public.rts (id, estate_id, number) values (v_rt, v_estate, 1);
  insert into public.blocks (id, estate_id, rt_id, code) values (v_block, v_estate, v_rt, 'A');
  insert into public.units (id, estate_id, block_id, rt_id, number, label) values (v_unit, v_estate, v_block, v_rt, '1', 'A-1');
  v_admin := tests.create_user('admin81-' || p_n || '@kir2.test', v_estate, array['super_admin']::public.app_role[]);
  v_sek := tests.create_user('sek81-' || p_n || '@kir2.test', v_estate, array['sekretaris']::public.app_role[]);
  v_warga := tests.create_user('warga81-' || p_n || '@kir2.test', v_estate);
  perform tests.make_resident(v_warga, v_unit, 'verified', true);
  insert into world values (p_n, v_estate, v_rt, v_block, v_unit, v_admin, v_sek, v_warga);
end $$;
select pg_temp.mk_estate(1);
select pg_temp.mk_estate(2);
select pg_temp.mk_estate(3, false);

-- Fault injection: notifications for estate 1 cannot be written. Everything that notifies fails for that estate only.
create function tests.boom() returns trigger language plpgsql as $$
begin
  if new.estate_id = (select estate from pg_temp.world where n = 1) then raise exception 'boom estate 1'; end if;
  return new;
end $$;
create trigger boom_notifications before insert on public.notifications for each row execute function tests.boom();

-- 1. Billing reminders -----------------------------------------------------------------------------------------------------
insert into public.bills (estate_id, unit_id, rt_id, block_id, bill_type, amount, due_date, period, status)
select w.estate, w.unit, w.rt, w.block, 'ipl', 150000, current_date + 3, date_trunc('month', current_date)::date, 'unpaid'
from world w;

select lives_ok($$select private.run_billing_reminders(current_date)$$, 'billing reminders do not raise when one estate fails');
select is((select count(*)::int from public.notifications n join world w on w.warga_id = n.user_id
  where w.n = 2 and n.data ->> 'event' = 'bill.due_soon'), 1, 'the healthy estate still gets its reminder');
select is((select count(*)::int from public.notifications n join world w on w.warga_id = n.user_id
  where w.n = 1 and n.data ->> 'event' = 'bill.due_soon'), 0, 'the failing estate sent nothing (its work was rolled back)');
select is((select count(*)::int from public.notifications n join world w on w.warga_id = n.user_id
  where w.n = 3 and n.data ->> 'event' = 'bill.due_soon'), 0, 'an inactive estate gets no reminders');
select is((select count(*)::int from public.job_runs j join world w on w.estate = j.estate_id
  where j.job_name = 'billing_reminders' and j.status = 'failed' and w.n = 1 and j.error = 'boom estate 1'), 1,
  'the failure is recorded with the estate id and the error');
select is((select count(*)::int from public.job_runs j join world w on w.estate = j.estate_id where j.job_name = 'billing_reminders' and w.n in (2, 3)), 0,
  'no failure rows for the healthy or the inactive estate');
select ok(exists (select 1 from public.job_runs where job_name = 'billing_reminders' and estate_id is null and status = 'failed'
  and error like '1 estate(s) failed%' and finished_at is not null), 'the overall run is marked failed with a pointer to the per-estate rows');

drop trigger boom_notifications on public.notifications;
select cmp_ok(private.run_billing_reminders(current_date), '>=', 1, 'after the fault is fixed the next run delivers the missed estate');
select is((select count(*)::int from public.notifications n join world w on w.warga_id = n.user_id
  where w.n = 1 and n.data ->> 'event' = 'bill.due_soon'), 1, 'the previously failing estate is caught up (no stale dedupe row)');
create trigger boom_notifications before insert on public.notifications for each row execute function tests.boom();

-- 2. Scheduled announcements ------------------------------------------------------------------------------------------------
insert into public.announcements (estate_id, author_id, title, body_md, audience_type, send_push, status, publish_at)
select w.estate, w.admin_id, 'Terjadwal ' || w.n, 'Isi', 'all', true, 'scheduled', now() - interval '1 minute'
from world w where w.n in (1, 2);
select lives_ok($$select private.publish_due_announcements()$$, 'publishing does not raise when one announcement fails');
select is((select a.status::text from public.announcements a join world w on w.estate = a.estate_id where w.n = 2), 'published',
  'the healthy estate announcement is published');
select is((select a.status::text from public.announcements a join world w on w.estate = a.estate_id where w.n = 1), 'scheduled',
  'the failing one stays scheduled (retried on the next run)');
select is((select count(*)::int from public.job_runs j join world w on w.estate = j.estate_id
  where j.job_name = 'publish_due_announcements' and j.status = 'failed' and w.n = 1), 1, 'its estate id is in job_runs');

-- 3. Security alerts ---------------------------------------------------------------------------------------------------------------
insert into public.sensitive_access_logs (estate_id, actor_id, field, reason_code, success, failure_reason)
select w.estate, w.admin_id, 'nik', 'other', false, 'not_in_scope' from world w, generate_series(1, 3);
select lives_ok($$select private.run_security_alerts()$$, 'security alerts do not raise when one estate fails');
select is((select count(*)::int from public.notifications n join world w on w.admin_id = n.user_id
  where w.n = 2 and n.data ->> 'event' = 'security.alert'), 1, 'the healthy estate admin is alerted');
select is((select count(*)::int from public.notifications n join world w on w.admin_id = n.user_id
  where w.n = 3 and n.data ->> 'event' = 'security.alert'), 0, 'an inactive estate is not scanned');
select is((select count(*)::int from public.job_runs j join world w on w.estate = j.estate_id
  where j.job_name = 'security_alerts' and j.status = 'failed' and w.n = 1), 1, 'the failing estate is logged for security_alerts');

-- 4. Visitor retention (runs for inactive estates too) --------------------------------------------------------------------------------
drop trigger boom_notifications on public.notifications;
create function tests.boom_visitors() returns trigger language plpgsql as $$
begin
  if new.estate_id = (select estate from pg_temp.world where n = 1) then raise exception 'boom visitors 1'; end if;
  return new;
end $$;
create trigger boom_visitor_logs before update on public.visitor_logs for each row execute function tests.boom_visitors();
insert into public.visitor_logs (estate_id, unit_id, rt_id, visitor_type, status, visitor_name, created_at)
select w.estate, w.unit, w.rt, 'guest', 'checked_out', 'Tamu Lama ' || w.n, now() - interval '14 months' from world w;
select lives_ok($$select private.anonymize_visitor_logs(now())$$, 'visitor retention does not raise when one estate fails');
select is((select count(*)::int from public.visitor_logs l join world w on w.estate = l.estate_id
  where w.n = 2 and l.anonymized_at is not null), 1, 'the healthy estate is anonymised');
select is((select count(*)::int from public.visitor_logs l join world w on w.estate = l.estate_id
  where w.n = 3 and l.anonymized_at is not null), 1, 'an inactive estate is still anonymised (retention is a legal duty)');
select is((select count(*)::int from public.visitor_logs l join world w on w.estate = l.estate_id
  where w.n = 1 and l.anonymized_at is not null), 0, 'the failing estate was rolled back');
select is((select count(*)::int from public.job_runs j join world w on w.estate = j.estate_id
  where j.job_name = 'visitor_data_retention' and j.status = 'failed' and w.n = 1), 1, 'and logged');
drop trigger boom_visitor_logs on public.visitor_logs;

-- 5. Vendor contract reminders (a job over the rows of all estates) --------------------------------------------------------------------
create trigger boom_notifications before insert on public.notifications for each row execute function tests.boom();
insert into public.vendors (id, estate_id, name, category)
select gen_random_uuid(), w.estate, 'Vendor ' || w.n, 'other' from world w where w.n in (1, 2);
insert into public.vendor_contracts (estate_id, vendor_id, title, start_date, end_date, reminder_days)
select v.estate_id, v.id, 'Kontrak ' || v.name, current_date - 300, current_date + 10, 30 from public.vendors v
where v.estate_id in (select estate from world where n in (1, 2));
select lives_ok($$select private.run_vendor_contract_reminders(current_date)$$, 'contract reminders do not raise when one contract fails');
select ok((select c.reminder_sent_at is not null from public.vendor_contracts c join world w on w.estate = c.estate_id where w.n = 2),
  'the healthy estate contract is reminded');
select ok((select c.reminder_sent_at is null from public.vendor_contracts c join world w on w.estate = c.estate_id where w.n = 1),
  'the failing contract stays pending');
select is((select count(*)::int from public.job_runs j join world w on w.estate = j.estate_id
  where j.job_name = 'vendor_contract_reminders' and j.status = 'failed' and w.n = 1), 1, 'the failing contract is logged with its estate');
drop trigger boom_notifications on public.notifications;

-- 6. Monthly bills: a broken estate must not stop the others ----------------------------------------------------------------------------
select pg_temp.mk_estate(4, true, 'Bad/Zone');
select pg_temp.mk_estate(5, false, 'Bad/Zone');
select lives_ok($$select private.cron_generate_monthly_bills()$$, 'monthly bill generation does not raise for a broken estate');
select is((select count(*)::int from public.job_runs j join world w on w.estate = j.estate_id
  where j.job_name = 'generate_monthly_bills' and j.status = 'failed' and w.n = 4), 1, 'the broken estate is logged');
select is((select count(*)::int from public.job_runs j join world w on w.estate = j.estate_id
  where j.job_name = 'generate_monthly_bills' and w.n = 5), 0, 'an inactive estate is not billed (and not even evaluated)');
select ok(exists (select 1 from public.job_runs where job_name = 'generate_monthly_bills' and estate_id is null and status = 'failed'
  and error like '1 estate(s) failed%'), 'the overall run is flagged for follow-up');
select is((select count(*)::int from public.job_runs j join world w on w.estate = j.estate_id
  where j.job_name = 'generate_monthly_bills' and w.n in (1, 2, 3)), 0, 'healthy estates have no failure rows');

-- 7. Failure log de-duplication ------------------------------------------------------------------------------------------------------------
select private.log_estate_job_failure('dedupe_job_81', (select estate from pg_temp.world where n = 1), 'same error');
select private.log_estate_job_failure('dedupe_job_81', (select estate from pg_temp.world where n = 1), 'same error');
select private.log_estate_job_failure('dedupe_job_81', (select estate from pg_temp.world where n = 1), 'another error');
select is((select count(*)::int from public.job_runs where job_name = 'dedupe_job_81'), 2,
  'the same error for the same estate is logged once, a different error again');

select * from finish();
rollback;
