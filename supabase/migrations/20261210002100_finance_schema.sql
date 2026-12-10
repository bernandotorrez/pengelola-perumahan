-- Migration 002100: Core finance schema, immutability triggers, views and RLS (docs/04 §7 & §19-20, 05 §4, T1.13)

-- 1. Tables (docs/04 §7)
create table public.cash_accounts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null,
  type public.cash_account_type not null,
  bank_name text,
  account_number text,
  account_holder text,
  is_payment_destination boolean not null default false,
  opening_balance bigint not null default 0,
  opening_date date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type = 'cash' or (bank_name is not null and account_number is not null))
);
create index cash_accounts_estate_idx on public.cash_accounts (estate_id);
alter table public.cash_accounts enable row level security;
revoke all on table public.cash_accounts from anon, authenticated;
grant select, insert, update on table public.cash_accounts to authenticated;

alter table public.estate_settings add constraint estate_settings_cash_fk
  foreign key (default_payment_cash_account_id) references public.cash_accounts(id);
create index estate_settings_cash_idx on public.estate_settings (default_payment_cash_account_id);

create table public.cash_categories (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  direction public.cash_direction not null,
  code text,
  name text not null,
  is_system boolean not null default false,
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  unique (estate_id, direction, name)
);
create unique index cash_categories_code_uidx on public.cash_categories (estate_id, code) where code is not null;
alter table public.cash_categories enable row level security;
revoke all on table public.cash_categories from anon, authenticated;
grant select, insert, update on table public.cash_categories to authenticated;

create table public.billing_rates (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  bill_type public.bill_type not null default 'ipl' check (bill_type = 'ipl'),
  amount bigint not null check (amount > 0),
  effective_from date not null check (extract(day from effective_from) = 1),
  note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (estate_id, bill_type, effective_from)
);
alter table public.billing_rates enable row level security;
revoke all on table public.billing_rates from anon, authenticated;
grant select on table public.billing_rates to authenticated;

create table public.levies (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null,
  description text,
  amount bigint not null check (amount > 0),
  due_date date not null,
  audience_rt_ids uuid[],
  cash_account_id uuid references public.cash_accounts(id),
  status public.publish_status not null default 'draft',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index levies_estate_status_idx on public.levies (estate_id, status);
create index levies_cash_idx on public.levies (cash_account_id);
alter table public.levies enable row level security;
revoke all on table public.levies from anon, authenticated;
grant select, insert, update on table public.levies to authenticated;

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),
  block_id uuid not null references public.blocks(id),
  bill_type public.bill_type not null,
  period date check (period is null or extract(day from period) = 1),
  levy_id uuid references public.levies(id),
  asset_loan_id uuid,
  description text,
  amount bigint not null check (amount >= 0),
  due_date date not null,
  status public.bill_status not null default 'unpaid',
  paid_at timestamptz,
  waived_reason text,
  waived_by uuid references auth.users(id),
  waive_approved_by uuid references auth.users(id),
  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (bill_type <> 'ipl' or period is not null),
  check (bill_type <> 'levy' or levy_id is not null),
  check (bill_type <> 'asset_rental' or asset_loan_id is not null)
);
create unique index bills_ipl_unit_period_uidx on public.bills (unit_id, period)
  where bill_type = 'ipl' and status <> 'cancelled';
create unique index bills_levy_unit_uidx on public.bills (unit_id, levy_id)
  where levy_id is not null and status <> 'cancelled';
create index bills_unit_status_idx on public.bills (unit_id, status, period);
create index bills_estate_period_status_idx on public.bills (estate_id, bill_type, period, status);
create index bills_rt_period_idx on public.bills (rt_id, period);
create index bills_block_period_idx on public.bills (block_id, period);
create index bills_estate_open_due_idx on public.bills (estate_id, due_date) where status in ('unpaid','pending_verification','waiver_pending');
create index bills_levy_idx on public.bills (levy_id) where levy_id is not null;
create index bills_asset_loan_idx on public.bills (asset_loan_id) where asset_loan_id is not null;
create index bills_waived_by_idx on public.bills (waived_by) where waived_by is not null;
alter table public.bills enable row level security;
alter table public.bills force row level security;
revoke all on table public.bills from anon, authenticated;
grant select on table public.bills to authenticated;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),
  submitted_by uuid references auth.users(id),
  method public.payment_method not null,
  amount bigint not null check (amount > 0),
  unique_code smallint check (unique_code between 0 and 999),
  transfer_date date,
  sender_bank text,
  proof_paths text[] not null default '{}',
  cash_account_id uuid references public.cash_accounts(id),
  status public.payment_status not null default 'pending',
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  gateway_provider text,
  gateway_ref text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (method <> 'transfer' or cardinality(proof_paths) between 1 and 3),
  check (status <> 'rejected' or rejection_reason is not null)
);
create index payments_estate_status_created_idx on public.payments (estate_id, status, created_at);
create index payments_unit_created_idx on public.payments (unit_id, created_at desc);
create index payments_rt_status_idx on public.payments (rt_id, status);
create index payments_cash_account_idx on public.payments (cash_account_id);
create index payments_submitted_by_idx on public.payments (submitted_by);
create index payments_reviewed_by_idx on public.payments (reviewed_by);
create unique index payments_gateway_ref_uidx on public.payments (gateway_provider, gateway_ref) where gateway_ref is not null;
alter table public.payments enable row level security;
alter table public.payments force row level security;
revoke all on table public.payments from anon, authenticated;
grant select on table public.payments to authenticated;

create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  payment_id uuid not null references public.payments(id),
  bill_id uuid not null references public.bills(id),
  amount bigint not null check (amount > 0),
  unique (payment_id, bill_id)
);
create index payment_allocations_bill_idx on public.payment_allocations (bill_id);
alter table public.payment_allocations enable row level security;
alter table public.payment_allocations force row level security;
revoke all on table public.payment_allocations from anon, authenticated;
grant select on table public.payment_allocations to authenticated;

create table public.unit_credits (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  amount bigint not null check (amount <> 0),
  source_payment_id uuid references public.payments(id),
  applied_payment_id uuid references public.payments(id),
  note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index unit_credits_unit_idx on public.unit_credits (unit_id);
create index unit_credits_source_idx on public.unit_credits (source_payment_id);
create index unit_credits_applied_idx on public.unit_credits (applied_payment_id);
alter table public.unit_credits enable row level security;
alter table public.unit_credits force row level security;
revoke all on table public.unit_credits from anon, authenticated;
grant select on table public.unit_credits to authenticated;

create table public.number_sequences (
  estate_id uuid not null references public.estates(id),
  scope text not null,
  last_value bigint not null default 0,
  primary key (estate_id, scope)
);
alter table public.number_sequences enable row level security;
alter table public.number_sequences force row level security;
revoke all on table public.number_sequences from anon, authenticated;

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  payment_id uuid not null unique references public.payments(id),
  unit_id uuid not null references public.units(id),
  number text not null,
  public_code text not null unique,
  issued_at timestamptz not null default now(),
  issued_by uuid references auth.users(id),
  snapshot jsonb not null,
  voided_at timestamptz,
  void_reason text,
  unique (estate_id, number)
);
create index receipts_unit_idx on public.receipts (unit_id, issued_at desc);
alter table public.receipts enable row level security;
alter table public.receipts force row level security;
revoke all on table public.receipts from anon, authenticated;
grant select on table public.receipts to authenticated;

create table public.cash_transactions (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  cash_account_id uuid not null references public.cash_accounts(id),
  category_id uuid not null references public.cash_categories(id),
  direction public.cash_direction not null,
  amount bigint not null check (amount > 0),
  trx_date date not null,
  description text not null check (char_length(description) <= 500),
  attachment_paths text[] not null default '{}',
  payment_id uuid references public.payments(id),
  vendor_id uuid,
  maintenance_ticket_id uuid,
  status public.cash_tx_status not null default 'posted',
  is_reclassification boolean not null default false,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  void_reason text,
  voided_by uuid references auth.users(id),
  voided_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'void' or void_reason is not null)
);
create index cash_tx_account_date_idx on public.cash_transactions (cash_account_id, trx_date desc) where status = 'posted';
create index cash_tx_estate_date_idx on public.cash_transactions (estate_id, trx_date desc);
create index cash_tx_category_idx on public.cash_transactions (category_id);
create index cash_tx_pending_idx on public.cash_transactions (estate_id) where status = 'pending_approval';
create unique index cash_tx_payment_cat_uidx on public.cash_transactions (payment_id, category_id, direction) where payment_id is not null and status <> 'void';
create index cash_tx_payment_idx on public.cash_transactions (payment_id) where payment_id is not null;
create index cash_tx_vendor_idx on public.cash_transactions (vendor_id) where vendor_id is not null;
create index cash_tx_ticket_idx on public.cash_transactions (maintenance_ticket_id) where maintenance_ticket_id is not null;
alter table public.cash_transactions enable row level security;
alter table public.cash_transactions force row level security;
revoke all on table public.cash_transactions from anon, authenticated;
grant select on table public.cash_transactions to authenticated;

create table public.finance_periods (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  period date not null check (extract(day from period) = 1),
  closed_at timestamptz not null default now(),
  closed_by uuid not null references auth.users(id),
  report_document_id uuid,
  summary jsonb not null,
  unique (estate_id, period)
);
alter table public.finance_periods enable row level security;
alter table public.finance_periods force row level security;
revoke all on table public.finance_periods from anon, authenticated;
grant select on table public.finance_periods to authenticated;

create table public.payment_gateway_events (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid references public.estates(id),
  provider text not null,
  provider_event_id text not null,
  payment_id uuid references public.payments(id),
  payload jsonb not null,
  signature_valid boolean not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text,
  unique (provider, provider_event_id)
);
create index pge_payment_idx on public.payment_gateway_events (payment_id);
alter table public.payment_gateway_events enable row level security;
alter table public.payment_gateway_events force row level security;
revoke all on table public.payment_gateway_events from anon, authenticated;

-- 2. Triggers & Private Helpers
create or replace function private.fill_location_from_unit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rt_id uuid;
  v_block_id uuid;
begin
  select u.rt_id, u.block_id into v_rt_id, v_block_id
  from public.units u
  where u.id = new.unit_id;

  if v_rt_id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if to_jsonb(new) ? 'block_id' then
    new := jsonb_populate_record(new, jsonb_build_object('rt_id', v_rt_id, 'block_id', v_block_id));
  else
    new := jsonb_populate_record(new, jsonb_build_object('rt_id', v_rt_id));
  end if;

  return new;
end;
$$;

create or replace function private.receipts_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
     or new.estate_id is distinct from old.estate_id
     or new.payment_id is distinct from old.payment_id
     or new.unit_id is distinct from old.unit_id
     or new.number is distinct from old.number
     or new.public_code is distinct from old.public_code
     or new.issued_at is distinct from old.issued_at
     or new.issued_by is distinct from old.issued_by
     or new.snapshot is distinct from old.snapshot then
    raise exception 'receipts.immutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function private.closed_period_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period date;
  v_old_period date;
begin
  v_period := date_trunc('month', new.trx_date)::date;
  if exists (
    select 1 from public.finance_periods fp
    where fp.estate_id = new.estate_id
      and fp.period = v_period
  ) then
    raise exception 'billing.period_closed' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' then
    v_old_period := date_trunc('month', old.trx_date)::date;
    if v_old_period <> v_period and exists (
      select 1 from public.finance_periods fp
      where fp.estate_id = old.estate_id
        and fp.period = v_old_period
    ) then
      raise exception 'billing.period_closed' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create or replace function private.protect_system_cash_category()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception 'finance.system_category_protected' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if old.is_system and (
    new.is_system is distinct from old.is_system
    or new.code is distinct from old.code
    or new.direction is distinct from old.direction
    or new.estate_id is distinct from old.estate_id
  ) then
    raise exception 'finance.system_category_protected' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create or replace function private.next_number(p_estate_id uuid, p_scope text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_val bigint;
begin
  insert into public.number_sequences (estate_id, scope, last_value)
  values (p_estate_id, p_scope, 1)
  on conflict (estate_id, scope) do update
    set last_value = public.number_sequences.last_value + 1
  returning last_value into v_val;

  return v_val;
end;
$$;
revoke execute on function private.next_number(uuid, text) from public, anon, authenticated;

create or replace function private.random_base32(p_len integer default 10)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(p_len);
  v_out text := '';
  i integer;
begin
  for i in 0..(p_len - 1) loop
    v_out := v_out || substr(v_alphabet, (get_byte(v_bytes, i) % length(v_alphabet)) + 1, 1);
  end loop;
  return v_out;
end;
$$;
revoke execute on function private.random_base32(integer) from public, anon, authenticated;

-- Attach triggers
create trigger set_updated_at before update on public.cash_accounts for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.levies for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.bills for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.payments for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.cash_transactions for each row execute function private.set_updated_at();

create trigger bills_fill before insert or update of unit_id on public.bills
  for each row execute function private.fill_location_from_unit();
create trigger payments_fill before insert or update of unit_id on public.payments
  for each row execute function private.fill_location_from_unit();

create trigger prevent_delete before delete on public.bills for each row execute function private.prevent_delete();
create trigger prevent_delete before delete on public.payments for each row execute function private.prevent_delete();
create trigger prevent_delete before delete on public.payment_allocations for each row execute function private.prevent_delete();
create trigger prevent_delete before delete on public.unit_credits for each row execute function private.prevent_delete();
create trigger prevent_delete before delete on public.receipts for each row execute function private.prevent_delete();
create trigger prevent_delete before delete on public.cash_transactions for each row execute function private.prevent_delete();
create trigger prevent_delete before delete on public.finance_periods for each row execute function private.prevent_delete();

create trigger receipts_immutable before update on public.receipts
  for each row execute function private.receipts_immutable();
create trigger closed_period_guard before insert or update on public.cash_transactions
  for each row execute function private.closed_period_guard();
create trigger protect_system_cash_category before update or delete on public.cash_categories
  for each row execute function private.protect_system_cash_category();

create trigger audit after insert or update on public.bills for each row execute function private.audit_row();
create trigger audit after insert or update on public.payments for each row execute function private.audit_row();
create trigger audit after insert or update on public.receipts for each row execute function private.audit_row();
create trigger audit after insert or update on public.cash_transactions for each row execute function private.audit_row();
create trigger audit after insert or update on public.cash_accounts for each row execute function private.audit_row();
create trigger audit after insert or update on public.billing_rates for each row execute function private.audit_row();

-- 3. Views (security_invoker = true, docs/04 §19)
create view public.v_unit_ipl_status with (security_invoker = true) as
select b.estate_id, b.unit_id, b.rt_id, b.block_id, b.period,
       sum(b.amount)::bigint as amount,
       case when bool_and(b.status in ('paid','waived')) then 'paid'
            when bool_or(b.status = 'pending_verification') then 'pending'
            else 'unpaid' end as status
from public.bills b
join public.units u on u.id = b.unit_id and u.is_billable
where b.bill_type = 'ipl' and b.status <> 'cancelled'
group by b.estate_id, b.unit_id, b.rt_id, b.block_id, b.period;
grant select on public.v_unit_ipl_status to authenticated;

create view public.v_cash_balances with (security_invoker = true) as
select a.id as cash_account_id, a.estate_id, a.name, a.type,
       (a.opening_balance
       + coalesce(sum(case when t.direction = 'in' then t.amount end) filter (where t.status = 'posted'), 0)
       - coalesce(sum(case when t.direction = 'out' then t.amount end) filter (where t.status = 'posted'), 0))::bigint as balance
from public.cash_accounts a
left join public.cash_transactions t on t.cash_account_id = a.id and t.trx_date >= a.opening_date
group by a.id;
grant select on public.v_cash_balances to authenticated;

-- 4. RLS Policies (docs/05-security.md §4 lines 138-149)
create policy cash_accounts_select on public.cash_accounts
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and ((select private.is_board()) or is_payment_destination)
  );

create policy cash_accounts_insert on public.cash_accounts
  for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','super_admin']))
  );

create policy cash_accounts_update on public.cash_accounts
  for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','super_admin']))
  )
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','super_admin']))
  );

create policy cash_categories_select on public.cash_categories
  for select to authenticated
  using (estate_id = (select private.estate_id()));

create policy cash_categories_insert on public.cash_categories
  for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and is_system = false
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','super_admin']))
  );

create policy cash_categories_update on public.cash_categories
  for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and not is_system
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','super_admin']))
  )
  with check (
    estate_id = (select private.estate_id())
    and not is_system
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','super_admin']))
  );

create policy billing_rates_select on public.billing_rates
  for select to authenticated
  using (estate_id = (select private.estate_id()));

create policy levies_select on public.levies
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and ((select private.is_board()) or status = 'published')
  );

create policy levies_insert on public.levies
  for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','super_admin']))
  );

create policy levies_update on public.levies
  for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and status = 'draft'
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','super_admin']))
  )
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','super_admin']))
  );

-- Bills: owner sees full history; occupant sees SINCE_MOVE_IN; FIN & RT_SCOPE see scoped
create policy bills_select on public.bills
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      unit_id = any((select private.my_owned_unit_ids())::uuid[])
      or (
        unit_id = any((select private.my_occupied_unit_ids())::uuid[])
        and (select private.my_move_in()) is not null
        and coalesce(period, (created_at at time zone 'Asia/Jakarta')::date) >= (select private.my_move_in())
      )
      or (select private.has_any_role(array['bendahara','ketua_rw','super_admin']))
      or rt_id = any((select private.rt_scopes())::uuid[])
    )
  );

create policy payments_select on public.payments
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      submitted_by = (select auth.uid())
      or unit_id = any((select private.my_owned_unit_ids())::uuid[])
      or (
        unit_id = any((select private.my_occupied_unit_ids())::uuid[])
        and (select private.my_move_in()) is not null
        and (created_at at time zone 'Asia/Jakarta')::date >= (select private.my_move_in())
      )
      or (select private.has_any_role(array['bendahara','ketua_rw','super_admin']))
      or rt_id = any((select private.rt_scopes())::uuid[])
    )
  );

create policy payment_allocations_select on public.payment_allocations
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and exists (
      select 1 from public.payments p
      where p.id = payment_id
    )
  );

create policy unit_credits_select on public.unit_credits
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      unit_id = any((select private.my_unit_ids())::uuid[])
      or (select private.has_any_role(array['bendahara','ketua_rw','super_admin']))
    )
  );

create policy receipts_select on public.receipts
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      unit_id = any((select private.my_owned_unit_ids())::uuid[])
      or (
        unit_id = any((select private.my_occupied_unit_ids())::uuid[])
        and (select private.my_move_in()) is not null
        and (issued_at at time zone 'Asia/Jakarta')::date >= (select private.my_move_in())
      )
      or exists (
        select 1 from public.payments p
        where p.id = payment_id
          and p.submitted_by = (select auth.uid())
      )
      or (select private.has_any_role(array['bendahara','ketua_rw','super_admin']))
    )
  );

-- Direct cash_transactions SELECT is BOARD only (residents read aggregate get_cash_summary)
create policy cash_transactions_select on public.cash_transactions
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.is_board())
  );

create policy finance_periods_select on public.finance_periods
  for select to authenticated
  using (estate_id = (select private.estate_id()));
