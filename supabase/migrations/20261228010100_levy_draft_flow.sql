-- Migration 20261228010100: incidental levies get a real draft step (docs D50).
-- create_levy already makes a draft and publish_levy publishes it; what was missing is changing or discarding a
-- draft and a safe table. A direct UPDATE could set status = 'published' without issuing any bill, so the table is
-- no longer updatable directly: drafts change through update_levy, are discarded through archive_levy (kept, never
-- deleted) and go out through publish_levy.

revoke update on public.levies from authenticated;

create or replace function public.update_levy(
  p_levy_id uuid,
  p_name text,
  p_description text,
  p_amount bigint,
  p_due_date date,
  p_audience_rt_ids uuid[] default null,
  p_cash_account_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_levy public.levies;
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
  if nullif(trim(coalesce(p_name, '')), '') is null or p_amount is null or p_amount <= 0 or p_due_date is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_levy from public.levies where id = p_levy_id for update;
  if v_levy.id is null or v_levy.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_levy.status <> 'draft' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if p_audience_rt_ids is not null and cardinality(p_audience_rt_ids) > 0 and exists (
    select 1 from unnest(p_audience_rt_ids) as rid
    where not exists (select 1 from public.rts r where r.id = rid and r.estate_id = v_estate_id)
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  update public.levies
  set name = trim(p_name),
      description = nullif(trim(coalesce(p_description, '')), ''),
      amount = p_amount,
      due_date = p_due_date,
      audience_rt_ids = case when p_audience_rt_ids is null or cardinality(p_audience_rt_ids) = 0 then null else p_audience_rt_ids end,
      cash_account_id = p_cash_account_id,
      updated_at = now()
  where id = p_levy_id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate_id, auth.uid(), 'rpc:update_levy', 'levies', p_levy_id,
          jsonb_build_object('name', trim(p_name), 'amount', p_amount, 'due_date', p_due_date));
end;
$$;
revoke execute on function public.update_levy(uuid, text, text, bigint, date, uuid[], uuid) from public, anon;
grant execute on function public.update_levy(uuid, text, text, bigint, date, uuid[], uuid) to authenticated;

create or replace function public.archive_levy(p_levy_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_levy public.levies;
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

  select * into v_levy from public.levies where id = p_levy_id for update;
  if v_levy.id is null or v_levy.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_levy.status <> 'draft' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  update public.levies set status = 'archived', updated_at = now() where id = p_levy_id;
  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate_id, auth.uid(), 'rpc:archive_levy', 'levies', p_levy_id, jsonb_build_object('name', v_levy.name));
end;
$$;
revoke execute on function public.archive_levy(uuid) from public, anon;
grant execute on function public.archive_levy(uuid) to authenticated;

-- publish_levy as in 20261210002800; only the notification wording changes, now like the monthly IPL one:
-- "Iuran {name} sudah dibuka", with the amount (dots whatever the server locale) and the due date.
create or replace function public.publish_levy(p_levy_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_levy public.levies;
  v_bill_ids uuid[];
  v_bill record;
  v_uids uuid[];
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_levy from public.levies where id = p_levy_id for update;
  if v_levy.id is null or v_levy.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_levy.status <> 'draft' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  update public.levies
  set status = 'published',
      updated_at = now()
  where id = p_levy_id;

  with inserted as (
    insert into public.bills (
      estate_id, unit_id, rt_id, block_id, bill_type, levy_id, description, amount, due_date, status
    )
    select v_estate_id, u.id, u.rt_id, u.block_id, 'levy', v_levy.id,
           v_levy.name, v_levy.amount, v_levy.due_date, 'unpaid'
    from public.units u
    where u.estate_id = v_estate_id
      and u.is_billable = true
      and (v_levy.audience_rt_ids is null or u.rt_id = any(v_levy.audience_rt_ids))
      and not exists (
        select 1 from public.bills b
        where b.unit_id = u.id
          and b.levy_id = v_levy.id
          and b.status <> 'cancelled'
      )
    returning id, unit_id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_bill_ids from inserted;

  for v_bill in
    select id, unit_id from public.bills where id = any(v_bill_ids)
  loop
    v_uids := private.get_unit_bill_recipients(v_bill.unit_id);
    perform private.notify_users(
      v_estate_id,
      v_uids,
      'billing',
      'Iuran ' || v_levy.name || ' sudah dibuka',
      'Tagihan sebesar Rp ' || replace(trim(to_char(v_levy.amount, '999,999,999,999')), ',', '.')
        || ' sudah dibuka untuk dibayar. Jatuh tempo ' || extract(day from v_levy.due_date)::int || ' '
        || (array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'])[extract(month from v_levy.due_date)::int]
        || ' ' || extract(year from v_levy.due_date)::int || '.',
      '/tagihan',
      jsonb_build_object('bill_id', v_bill.id, 'levy_id', v_levy.id),
      'normal',
      true
    );
  end loop;

  return coalesce(array_length(v_bill_ids, 1), 0);
end;
$$;
revoke execute on function public.publish_levy(uuid) from public, anon;
grant execute on function public.publish_levy(uuid) to authenticated;
