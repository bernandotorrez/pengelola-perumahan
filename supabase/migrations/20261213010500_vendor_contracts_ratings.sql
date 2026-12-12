-- Migration 010500: Vendor contracts with expiry reminders, ratings after finished tickets and vendor history
-- (docs/01 F16 BR16.2-16.4, 04 §16, 05 §4, 07 §2.7 & §4, T4.04)

create table public.vendor_contracts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  vendor_id uuid not null references public.vendors(id),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  value bigint check (value >= 0),
  start_date date not null,
  end_date date,
  document_id uuid references public.documents(id),
  status public.contract_status not null default 'active',
  reminder_days smallint not null default 30 check (reminder_days between 1 and 180),
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create index vendor_contracts_vendor_idx on public.vendor_contracts (vendor_id);
create index vendor_contracts_end_idx on public.vendor_contracts (end_date) where status = 'active';
create index vendor_contracts_doc_idx on public.vendor_contracts (document_id);
create index vendor_contracts_estate_idx on public.vendor_contracts (estate_id);

create trigger set_updated_at before update on public.vendor_contracts
  for each row execute function private.set_updated_at();
create trigger audit after insert or update on public.vendor_contracts
  for each row execute function private.audit_row();

alter table public.vendor_contracts enable row level security;
revoke all on public.vendor_contracts from public, anon, authenticated;
grant select on public.vendor_contracts to authenticated;
grant insert (id, estate_id, vendor_id, title, value, start_date, end_date, document_id, status, reminder_days)
  on public.vendor_contracts to authenticated;
grant update (title, value, start_date, end_date, document_id, status, reminder_days)
  on public.vendor_contracts to authenticated;

create policy vendor_contracts_read on public.vendor_contracts for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_board()));
create policy vendor_contracts_create on public.vendor_contracts for insert to authenticated
  with check (estate_id = (select private.estate_id()) and (select private.is_operations_manager()));
create policy vendor_contracts_edit on public.vendor_contracts for update to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_operations_manager()))
  with check (estate_id = (select private.estate_id()) and (select private.is_operations_manager()));

create function private.validate_vendor_contract()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.vendors v where v.id = new.vendor_id and v.estate_id = new.estate_id)
    or (new.document_id is not null and not exists (
      select 1 from public.documents d where d.id = new.document_id and d.estate_id = new.estate_id)) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  -- A contract that was extended or re-timed deserves a fresh reminder.
  if tg_op = 'UPDATE' and (new.end_date is distinct from old.end_date or new.reminder_days <> old.reminder_days) then
    new.reminder_sent_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_vendor_contract() from public, anon, authenticated;
create trigger validate_vendor_contract before insert or update on public.vendor_contracts
  for each row execute function private.validate_vendor_contract();

create table public.vendor_ratings (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  vendor_id uuid not null references public.vendors(id),
  ticket_id uuid references public.maintenance_tickets(id),
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  rated_by uuid not null references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (ticket_id, rated_by)
);
create index vendor_ratings_vendor_idx on public.vendor_ratings (vendor_id);
create index vendor_ratings_ticket_idx on public.vendor_ratings (ticket_id);
create index vendor_ratings_rated_by_idx on public.vendor_ratings (rated_by);
create index vendor_ratings_estate_idx on public.vendor_ratings (estate_id);

alter table public.vendor_ratings enable row level security;
revoke all on public.vendor_ratings from public, anon, authenticated;
grant select on public.vendor_ratings to authenticated;
create policy vendor_ratings_read on public.vendor_ratings for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_board()));

-- One rating per rater and finished ticket; rating again replaces the earlier one.
create function public.rate_vendor(p_vendor_id uuid, p_ticket_id uuid, p_rating integer, p_comment text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_comment text := nullif(btrim(p_comment), '');
begin
  if v_estate is null or auth.uid() is null or not private.aal2() or not private.has_board_role_fresh() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_rating is null or p_rating not between 1 and 5 or char_length(v_comment) > 1000 then
    raise exception 'vendors.invalid_rating';
  end if;
  if not exists (
    select 1 from public.maintenance_tickets t
    where t.estate_id = v_estate and t.id = p_ticket_id and t.vendor_id = p_vendor_id and t.status = 'done'
  ) then
    raise exception 'vendors.rating_unavailable';
  end if;

  insert into public.vendor_ratings (estate_id, vendor_id, ticket_id, rating, comment, rated_by)
  values (v_estate, p_vendor_id, p_ticket_id, p_rating, v_comment, auth.uid())
  on conflict (ticket_id, rated_by) do update set rating = excluded.rating, comment = excluded.comment,
    created_at = now();
end;
$$;

-- Aggregates for the vendor profile: workload, average rating and money paid via linked cash transactions.
create function public.get_vendor_overview(p_vendor_id uuid)
returns table (ticket_count integer, done_count integer, rating_count integer, rating_average numeric,
  total_paid bigint, pending_amount bigint)
language sql stable security definer set search_path = ''
as $$
  select
    (select count(*)::integer from public.maintenance_tickets t where t.estate_id = v.estate_id and t.vendor_id = v.id),
    (select count(*)::integer from public.maintenance_tickets t
      where t.estate_id = v.estate_id and t.vendor_id = v.id and t.status = 'done'),
    (select count(*)::integer from public.vendor_ratings r where r.estate_id = v.estate_id and r.vendor_id = v.id),
    (select round(avg(r.rating), 2) from public.vendor_ratings r where r.estate_id = v.estate_id and r.vendor_id = v.id),
    coalesce((select sum(c.amount) from public.cash_transactions c
      where c.estate_id = v.estate_id and c.vendor_id = v.id and c.direction = 'out' and c.status = 'posted'), 0)::bigint,
    coalesce((select sum(c.amount) from public.cash_transactions c
      where c.estate_id = v.estate_id and c.vendor_id = v.id and c.direction = 'out' and c.status = 'pending_approval'), 0)::bigint
  from public.vendors v
  where v.estate_id = (select private.estate_id()) and v.id = p_vendor_id and (select private.is_board())
$$;

-- Daily reminder 30 days (reminder_days) before a contract ends: secretary and RW head are told once.
create function private.run_vendor_contract_reminders(p_reference_date date default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_run_id bigint;
  v_contract record;
  v_count integer := 0;
begin
  insert into public.job_runs (job_name, status) values ('vendor_contract_reminders', 'running')
  returning id into v_run_id;

  update public.vendor_contracts c set status = 'expired'
  from public.estates e
  where e.id = c.estate_id and c.status = 'active' and c.end_date is not null
    and c.end_date < coalesce(p_reference_date, (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date);

  for v_contract in
    select c.id, c.estate_id, c.title, c.end_date, c.vendor_id, v.name as vendor_name,
      coalesce(p_reference_date, (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date) as today
    from public.vendor_contracts c
    join public.vendors v on v.id = c.vendor_id
    join public.estates e on e.id = c.estate_id
    where c.status = 'active' and c.end_date is not null and c.reminder_sent_at is null
      and c.end_date >= coalesce(p_reference_date, (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date)
      and c.end_date - c.reminder_days <= coalesce(p_reference_date, (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date)
    order by c.end_date, c.id
    for update of c skip locked
  loop
    perform private.notify_users(v_contract.estate_id,
      private.board_user_ids(v_contract.estate_id, array['sekretaris','ketua_rw']::public.app_role[]),
      'system', 'Kontrak vendor segera berakhir: ' || v_contract.vendor_name,
      v_contract.title || ' berakhir pada ' || to_char(v_contract.end_date, 'DD-MM-YYYY') || ' (' ||
        (v_contract.end_date - v_contract.today) || ' hari lagi).',
      '/admin/vendor/' || v_contract.vendor_id,
      jsonb_build_object('contract_id', v_contract.id, 'vendor_id', v_contract.vendor_id,
        'end_date', v_contract.end_date));
    update public.vendor_contracts set reminder_sent_at = now() where id = v_contract.id;
    v_count := v_count + 1;
  end loop;

  update public.job_runs set finished_at = now(), status = 'success', rows_affected = v_count where id = v_run_id;
  return v_count;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;

revoke all on function public.rate_vendor(uuid, uuid, integer, text), public.get_vendor_overview(uuid),
  private.run_vendor_contract_reminders(date) from public, anon, authenticated;
grant execute on function public.rate_vendor(uuid, uuid, integer, text), public.get_vendor_overview(uuid)
  to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'vendor_contract_reminders') then
      perform cron.unschedule('vendor_contract_reminders');
    end if;
    -- 08:00 WIB
    perform cron.schedule('vendor_contract_reminders', '0 1 * * *',
      'select private.run_vendor_contract_reminders();');
  end if;
end;
$$;
