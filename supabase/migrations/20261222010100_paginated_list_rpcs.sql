-- Migration 20261222010100: server-side list pages and summaries (docs/superpowers/specs/2026-12-17-paginasi-server-design.md §6)
-- All functions run with the caller's rights (security invoker): RLS decides which rows exist for them.

create or replace function public.list_resident_directory(
  p_rt_id uuid default null,
  p_status text default null,
  p_search text default null,
  p_limit integer default 10,
  p_offset integer default 0
)
returns table (
  resident_id uuid,
  household_id uuid,
  rt_id uuid,
  rt_number smallint,
  unit_label text,
  occupancy text,
  household_status text,
  full_name text,
  relationship text,
  gender text,
  residency_status text,
  phone text,
  occupation text,
  total_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    r.id,
    r.household_id,
    r.rt_id,
    coalesce(t.number, 0)::smallint,
    coalesce(u.label, '-'),
    coalesce(h.occupancy::text, 'other'),
    coalesce(h.status::text, 'pending_verification'),
    r.full_name,
    r.relationship::text,
    r.gender::text,
    r.residency_status::text,
    r.phone,
    r.occupation,
    count(*) over ()
  from public.residents r
  left join public.households h on h.id = r.household_id
  left join public.units u on u.id = h.unit_id
  left join public.rts t on t.id = h.rt_id
  cross join lateral (
    -- %, _ and \ in the search text match themselves
    select case
      when nullif(btrim(coalesce(p_search, '')), '') is null then null
      else '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    end as pattern
  ) s
  where r.is_active
    and (p_rt_id is null or r.rt_id = p_rt_id)
    and (p_status is null or coalesce(h.status::text, 'pending_verification') = p_status)
    and (s.pattern is null or r.full_name ilike s.pattern or u.label ilike s.pattern)
  order by r.full_name, r.id
  limit least(greatest(coalesce(p_limit, 10), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke execute on function public.list_resident_directory(uuid, text, text, integer, integer) from public, anon;
grant execute on function public.list_resident_directory(uuid, text, text, integer, integer) to authenticated;

create or replace function public.get_resident_directory_summary()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'residents', count(*),
    'households', count(distinct r.household_id),
    'verified', count(distinct r.household_id) filter (where h.status = 'verified'),
    'pending', count(distinct r.household_id)
      filter (where coalesce(h.status::text, 'pending_verification') = 'pending_verification')
  )
  from public.residents r
  left join public.households h on h.id = r.household_id
  where r.is_active;
$$;
revoke execute on function public.get_resident_directory_summary() from public, anon;
grant execute on function public.get_resident_directory_summary() to authenticated;

create or replace function public.get_bill_summary(
  p_period date default null,
  p_status text default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'total', count(*),
    'paid', count(*) filter (where b.status = 'paid'),
    'unpaid_amount', coalesce(sum(b.amount) filter (where b.status = 'unpaid'), 0)::bigint,
    'pending', count(*) filter (where b.status in ('pending_verification', 'waiver_pending'))
  )
  from public.bills b
  where (p_period is null or b.period = p_period)
    and (p_status is null or b.status::text = p_status);
$$;
revoke execute on function public.get_bill_summary(date, text) from public, anon;
grant execute on function public.get_bill_summary(date, text) to authenticated;

create or replace function public.get_cash_tx_summary(
  p_account uuid default null,
  p_status text default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'in_total', coalesce(sum(t.amount) filter (where t.status = 'posted' and t.direction = 'in'), 0)::bigint,
    'out_total', coalesce(sum(t.amount) filter (where t.status = 'posted' and t.direction = 'out'), 0)::bigint,
    'pending_count', count(*) filter (where t.status = 'pending_approval')
  )
  from public.cash_transactions t
  where (p_account is null or t.cash_account_id = p_account)
    and (p_status is null or t.status::text = p_status);
$$;
revoke execute on function public.get_cash_tx_summary(uuid, text) from public, anon;
grant execute on function public.get_cash_tx_summary(uuid, text) to authenticated;
