-- Migration 003100: Resident cash transparency RPC (zero PII, zero attachments, zero reclassifications) (docs/01 BR02.7, 05 §4, 07 §2.2, T1.23)

create or replace function public.get_cash_summary(
  p_from date,
  p_to date,
  p_cash_account_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_from date := coalesce(p_from, date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date);
  v_to date := coalesce(p_to, (date_trunc('month', (now() at time zone 'Asia/Jakarta')::date) + interval '1 month - 1 day')::date);
  v_trend_end date := date_trunc('month', v_to)::date;
  v_trend_start date := (date_trunc('month', v_to) - interval '11 months')::date;
  v_balances jsonb;
  v_trend jsonb;
  v_by_category jsonb;
  v_expenses jsonb;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if p_cash_account_id is not null and not exists (
    select 1 from public.cash_accounts ca
    where ca.id = p_cash_account_id and ca.estate_id = v_estate_id
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.name), '[]'::jsonb)
  into v_balances
  from (
    select
      a.id as cash_account_id,
      a.name,
      a.type,
      (
        a.opening_balance
        + coalesce(sum(case when t.direction = 'in' then t.amount end) filter (where t.status = 'posted'), 0)
        - coalesce(sum(case when t.direction = 'out' then t.amount end) filter (where t.status = 'posted'), 0)
      )::bigint as balance
    from public.cash_accounts a
    left join public.cash_transactions t on t.cash_account_id = a.id and t.trx_date >= a.opening_date
    where a.estate_id = v_estate_id
      and a.is_active = true
      and (p_cash_account_id is null or a.id = p_cash_account_id)
    group by a.id
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.period), '[]'::jsonb)
  into v_trend
  from (
    select
      m::date as period,
      coalesce(sum(t.amount) filter (where t.direction = 'in'), 0)::bigint as total_in,
      coalesce(sum(t.amount) filter (where t.direction = 'out'), 0)::bigint as total_out
    from generate_series(v_trend_start, v_trend_end, interval '1 month') as m
    left join public.cash_transactions t
      on t.estate_id = v_estate_id
     and t.status = 'posted'
     and not t.is_reclassification
     and date_trunc('month', t.trx_date)::date = m::date
     and (p_cash_account_id is null or t.cash_account_id = p_cash_account_id)
    group by m
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.direction, sub.total desc), '[]'::jsonb)
  into v_by_category
  from (
    select
      t.direction,
      c.name as category_name,
      sum(t.amount)::bigint as total
    from public.cash_transactions t
    join public.cash_categories c on c.id = t.category_id
    where t.estate_id = v_estate_id
      and t.status = 'posted'
      and not t.is_reclassification
      and t.trx_date between v_from and v_to
      and (p_cash_account_id is null or t.cash_account_id = p_cash_account_id)
    group by t.direction, c.name
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.trx_date desc, sub.id asc), '[]'::jsonb)
  into v_expenses
  from (
    select
      t.id,
      t.trx_date,
      c.name as category_name,
      t.description,
      t.amount
    from public.cash_transactions t
    join public.cash_categories c on c.id = t.category_id
    where t.estate_id = v_estate_id
      and t.direction = 'out'
      and t.status = 'posted'
      and not t.is_reclassification
      and t.trx_date between v_from and v_to
      and (p_cash_account_id is null or t.cash_account_id = p_cash_account_id)
    order by t.trx_date desc, t.created_at desc
    limit 100
  ) sub;

  return jsonb_build_object(
    'balances', v_balances,
    'monthly_trend', v_trend,
    'by_category', v_by_category,
    'expenses', v_expenses
  );
end;
$$;
revoke execute on function public.get_cash_summary(date, date, uuid) from public, anon;
grant execute on function public.get_cash_summary(date, date, uuid) to authenticated;
