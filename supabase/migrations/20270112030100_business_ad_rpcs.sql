-- Migration 20270112030100: the life of a paid UMKM advertisement, from draft to paid (D62, T3.21).
-- Resident: save, submit, withdraw. Moderator: approve (locks the price, holds the days, raises the bill) or reject.
-- Payment is the ordinary bill flow; triggers on bills turn a paid ad bill into a scheduled/active ad and book the
-- income under "Iklan UMKM", so approve_payment / record_cash_payment / void_receipt stay exactly as they are.
-- The daily job that starts and ends ads, and the push, come in T3.22.

create function private.estate_today(p_estate_id uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone coalesce((select e.timezone from public.estates e where e.id = p_estate_id), 'Asia/Jakarta'))::date
$$;
revoke all on function private.estate_today(uuid) from public, anon, authenticated;

-- Ad slots taken on each day of a window. Approved ads hold their days while the bill is still open.
create function private.ad_slots_used(p_estate_id uuid, p_day date)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::int from public.business_ads a
  where a.estate_id = p_estate_id and a.status in ('awaiting_payment', 'scheduled', 'active')
    and a.starts_on <= p_day and a.ends_on >= p_day
$$;
revoke all on function private.ad_slots_used(uuid, date) from public, anon, authenticated;

create function private.ad_moderator_ids(p_estate_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct r.user_id), '{}'::uuid[])
  from public.user_roles r
  where r.estate_id = p_estate_id and r.revoked_at is null and r.role in ('sekretaris', 'ketua_rw', 'super_admin')
$$;
revoke all on function private.ad_moderator_ids(uuid) from public, anon, authenticated;

-- 1. Quote and availability (any verified resident may ask, to show the price before ordering)
create function public.get_ad_quote(p_days integer, p_with_push boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_s public.estate_settings;
begin
  if not private.is_business_resident() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_s from public.estate_settings where estate_id = private.estate_id();
  return jsonb_build_object(
    'enabled', v_s.ad_enabled,
    'price_per_day', v_s.ad_price_per_day,
    'push_price', v_s.ad_push_price,
    'push_offered', v_s.ad_push_price > 0,
    'min_days', v_s.ad_min_days,
    'max_days', v_s.ad_max_days,
    'payment_due_days', v_s.ad_payment_due_days,
    'days', p_days,
    'total', greatest(coalesce(p_days, 0), 0)::bigint * v_s.ad_price_per_day
             + case when coalesce(p_with_push, false) then v_s.ad_push_price else 0 end
  );
end;
$$;

create function public.get_ad_availability(p_start date, p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_max smallint;
begin
  if not private.is_business_resident() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_start is null or p_days is null or p_days not between 1 and 365 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  select ad_max_concurrent into v_max from public.estate_settings where estate_id = v_estate_id;
  return coalesce((
    select jsonb_agg(jsonb_build_object('day', d::date, 'used', private.ad_slots_used(v_estate_id, d::date), 'max', v_max) order by d)
    from generate_series(p_start, p_start + (p_days - 1), interval '1 day') as d
  ), '[]'::jsonb);
end;
$$;

-- 2. Owner: save a draft (insert or edit), submit, withdraw
create function public.save_business_ad(
  p_id uuid,
  p_business_id uuid,
  p_title text,
  p_body text,
  p_image_path text,
  p_start date,
  p_days integer,
  p_with_push boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_business public.businesses;
  v_ad public.business_ads;
  v_s public.estate_settings;
begin
  if v_estate_id is null or v_uid is null or not private.is_business_resident() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_business from public.businesses
  where id = p_business_id and estate_id = v_estate_id and owner_id = v_uid;
  if v_business.id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_id is null or p_start is null or p_days is null
     or char_length(btrim(coalesce(p_title, ''))) not between 1 and 60
     or char_length(btrim(coalesce(p_body, ''))) not between 1 and 140 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_s from public.estate_settings where estate_id = v_estate_id;
  if not v_s.ad_enabled then
    raise exception 'ads.disabled' using errcode = 'P0001';
  end if;
  if v_business.status <> 'active' then
    raise exception 'ads.business_not_active' using errcode = 'P0001';
  end if;

  select * into v_ad from public.business_ads where id = p_id for update;
  if v_ad.id is not null then
    if v_ad.estate_id <> v_estate_id or v_ad.owner_id <> v_uid or v_ad.business_id <> p_business_id then
      raise exception 'common.forbidden' using errcode = '42501';
    end if;
    if v_ad.status not in ('draft', 'rejected') then
      raise exception 'ads.invalid_status' using errcode = 'P0001';
    end if;
  end if;

  if p_days not between v_s.ad_min_days and v_s.ad_max_days then
    raise exception 'ads.days_out_of_range' using errcode = 'P0001';
  end if;
  if p_start < private.estate_today(v_estate_id) then
    raise exception 'ads.start_in_past' using errcode = 'P0001';
  end if;
  if coalesce(p_with_push, false) and v_s.ad_push_price <= 0 then
    raise exception 'ads.push_unavailable' using errcode = 'P0001';
  end if;
  -- The picture must already belong to the business (logo, gallery or a product photo): the media policies then
  -- let every resident see it, and nothing new is uploaded for an ad.
  if p_image_path is not null and not (
    p_image_path = v_business.logo_path
    or p_image_path = any(v_business.photo_paths)
    or exists (select 1 from public.business_products bp
               where bp.estate_id = v_estate_id and bp.business_id = p_business_id and bp.photo_path = p_image_path)
  ) then
    raise exception 'ads.invalid_image' using errcode = 'P0001';
  end if;

  if v_ad.id is null then
    insert into public.business_ads (id, estate_id, business_id, owner_id, title, body, image_path,
      requested_start, days, with_push, price_per_day, push_price)
    values (p_id, v_estate_id, p_business_id, v_uid, btrim(p_title), btrim(p_body), p_image_path,
      p_start, p_days, coalesce(p_with_push, false), v_s.ad_price_per_day, v_s.ad_push_price);
  else
    update public.business_ads
    set title = btrim(p_title), body = btrim(p_body), image_path = p_image_path, requested_start = p_start,
        days = p_days, with_push = coalesce(p_with_push, false), price_per_day = v_s.ad_price_per_day,
        push_price = v_s.ad_push_price, status = 'draft', rejection_reason = null, reviewed_by = null, reviewed_at = null
    where id = p_id;
  end if;
  return p_id;
end;
$$;

create function public.submit_business_ad(p_ad_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_ad public.business_ads;
  v_s public.estate_settings;
  v_business public.businesses;
begin
  if v_estate_id is null or v_uid is null or not private.is_business_resident() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_ad from public.business_ads where id = p_ad_id and estate_id = v_estate_id for update;
  if v_ad.id is null or v_ad.owner_id <> v_uid then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_ad.status <> 'draft' then
    raise exception 'ads.invalid_status' using errcode = 'P0001';
  end if;
  select * into v_s from public.estate_settings where estate_id = v_estate_id;
  if not v_s.ad_enabled then
    raise exception 'ads.disabled' using errcode = 'P0001';
  end if;
  select * into v_business from public.businesses where id = v_ad.business_id and estate_id = v_estate_id;
  if v_business.status <> 'active' then
    raise exception 'ads.business_not_active' using errcode = 'P0001';
  end if;
  if v_ad.requested_start < private.estate_today(v_estate_id) then
    raise exception 'ads.start_in_past' using errcode = 'P0001';
  end if;

  update public.business_ads set status = 'pending_review' where id = p_ad_id;

  perform private.notify_users(v_estate_id, array_remove(private.ad_moderator_ids(v_estate_id), v_uid), 'umkm_ad',
    'Iklan baru perlu ditinjau', v_business.name || ': ' || v_ad.title, '/admin/umkm/iklan',
    jsonb_build_object('ad_id', p_ad_id), 'normal', false);
end;
$$;

create function public.cancel_business_ad(p_ad_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_ad public.business_ads;
  v_bill public.bills;
begin
  if v_estate_id is null or v_uid is null or not private.is_business_resident() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_ad from public.business_ads where id = p_ad_id and estate_id = v_estate_id for update;
  if v_ad.id is null or v_ad.owner_id <> v_uid then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_ad.status not in ('draft', 'rejected', 'pending_review', 'awaiting_payment') then
    raise exception 'ads.invalid_status' using errcode = 'P0001';
  end if;

  if v_ad.status = 'awaiting_payment' then
    select * into v_bill from public.bills where id = v_ad.bill_id for update;
    -- A transfer that is being verified cannot be pulled from under the treasurer.
    if v_bill.status <> 'unpaid' then
      raise exception 'ads.invalid_status' using errcode = 'P0001';
    end if;
    update public.bills set status = 'cancelled', cancelled_reason = 'Iklan dibatalkan oleh pemilik' where id = v_bill.id;
  end if;
  update public.business_ads set status = 'cancelled' where id = p_ad_id;
end;
$$;

-- 3. Moderator: approve or reject
create function public.moderate_business_ad(p_ad_id uuid, p_approve boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_ad public.business_ads;
  v_business public.businesses;
  v_unit public.units;
  v_s public.estate_settings;
  v_start date;
  v_end date;
  v_total bigint;
  v_due date;
  v_bill_id uuid;
  v_day date;
begin
  if not private.is_business_moderator() then
    raise insufficient_privilege;
  end if;
  select * into v_ad from public.business_ads where id = p_ad_id and estate_id = v_estate_id for update;
  if v_ad.id is null then
    raise insufficient_privilege;
  end if;
  if v_ad.status <> 'pending_review' or p_approve is null then
    raise exception 'ads.invalid_status' using errcode = 'P0001';
  end if;
  if v_ad.owner_id = v_uid then
    raise exception 'ads.self_review_forbidden' using errcode = 'P0001';
  end if;
  select * into v_business from public.businesses where id = v_ad.business_id and estate_id = v_estate_id;

  if not p_approve then
    if char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500 then
      raise exception 'ads.rejection_required' using errcode = 'P0001';
    end if;
    update public.business_ads
    set status = 'rejected', rejection_reason = btrim(p_reason), reviewed_by = v_uid, reviewed_at = now()
    where id = p_ad_id;
    perform private.notify_users(v_estate_id, array[v_ad.owner_id], 'umkm_ad',
      'Iklan ditolak: ' || v_ad.title, btrim(p_reason), '/umkm/' || v_ad.business_id::text,
      jsonb_build_object('ad_id', p_ad_id), 'normal', true);
    return;
  end if;

  select * into v_s from public.estate_settings where estate_id = v_estate_id;
  if not v_s.ad_enabled then
    raise exception 'ads.disabled' using errcode = 'P0001';
  end if;
  if v_business.status <> 'active' then
    raise exception 'ads.business_not_active' using errcode = 'P0001';
  end if;
  select * into v_unit from public.units where id = v_business.unit_id and estate_id = v_estate_id;

  -- Serialise approvals of one estate so two moderators cannot take the last slot together.
  perform pg_advisory_xact_lock(hashtextextended('business_ads:' || v_estate_id::text, 0));
  v_start := greatest(v_ad.requested_start, private.estate_today(v_estate_id));
  v_end := v_start + (v_ad.days - 1);
  for v_day in select d::date from generate_series(v_start, v_end, interval '1 day') as d loop
    if private.ad_slots_used(v_estate_id, v_day) >= v_s.ad_max_concurrent then
      raise exception 'ads.no_slot' using errcode = 'P0001';
    end if;
  end loop;

  -- The price is locked here: later changes to the tariff do not touch an approved ad.
  v_total := v_ad.days::bigint * v_s.ad_price_per_day + case when v_ad.with_push then v_s.ad_push_price else 0 end;
  v_due := private.estate_today(v_estate_id) + v_s.ad_payment_due_days;

  update public.business_ads
  set status = 'awaiting_payment', price_per_day = v_s.ad_price_per_day, push_price = v_s.ad_push_price,
      total_amount = v_total, starts_on = v_start, ends_on = v_end, reviewed_by = v_uid, reviewed_at = now(),
      rejection_reason = null
  where id = p_ad_id;

  insert into public.bills (estate_id, unit_id, bill_type, ad_id, description, amount, due_date)
  values (v_estate_id, v_unit.id, 'umkm_ad', p_ad_id,
    'Iklan ' || v_business.name || ' (' || v_ad.days || ' hari' || case when v_ad.with_push then ' + push' else '' end || ')',
    v_total, v_due)
  returning id into v_bill_id;
  update public.business_ads set bill_id = v_bill_id where id = p_ad_id;

  perform private.notify_users(v_estate_id, array[v_ad.owner_id], 'umkm_ad',
    'Iklan disetujui, segera dibayar: ' || v_ad.title,
    'Tagihan Rp ' || to_char(v_total, 'FM999G999G999G999') || ' jatuh tempo ' || to_char(v_due, 'DD/MM/YYYY') || '.',
    '/tagihan', jsonb_build_object('ad_id', p_ad_id, 'bill_id', v_bill_id), 'normal', true);
end;
$$;

-- 4. Residents: ads that are live today. Hidden with the business; never shown to accounts without a verified house.
create function public.list_active_ads()
returns table (
  ad_id uuid,
  business_id uuid,
  business_name text,
  title text,
  body text,
  image_path text,
  ends_on date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_today date;
begin
  if v_estate_id is null or not private.is_business_resident() then
    return;
  end if;
  v_today := private.estate_today(v_estate_id);
  return query
  select a.id, a.business_id, b.name, a.title, a.body, a.image_path, a.ends_on
  from public.business_ads a
  join public.businesses b on (b.estate_id, b.id) = (a.estate_id, a.business_id)
  where a.estate_id = v_estate_id and a.status in ('scheduled', 'active') and b.status = 'active'
    and a.starts_on <= v_today and a.ends_on >= v_today
  order by a.starts_on desc, a.id;
end;
$$;

revoke execute on function public.get_ad_quote(integer, boolean), public.get_ad_availability(date, integer),
  public.save_business_ad(uuid, uuid, text, text, text, date, integer, boolean), public.submit_business_ad(uuid),
  public.cancel_business_ad(uuid), public.moderate_business_ad(uuid, boolean, text), public.list_active_ads()
  from public, anon;
grant execute on function public.get_ad_quote(integer, boolean), public.get_ad_availability(date, integer),
  public.save_business_ad(uuid, uuid, text, text, text, date, integer, boolean), public.submit_business_ad(uuid),
  public.cancel_business_ad(uuid), public.moderate_business_ad(uuid, boolean, text), public.list_active_ads()
  to authenticated;

-- 5. Bill triggers.
-- Before: an ad bill is never waived (it is withdrawn with the ad), and voiding its receipt cancels the bill instead of
-- reopening it, because the ad stops with it.
create function private.ad_bill_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('waived', 'waiver_pending') then
    raise exception 'ads.bill_not_waivable' using errcode = 'P0001';
  end if;
  if old.status = 'paid' and new.status = 'unpaid' then
    new.status := 'cancelled';
    new.paid_at := null;
    new.cancelled_reason := 'Kuitansi iklan dibatalkan';
  end if;
  return new;
end;
$$;
create trigger ad_bill_guard before update of status on public.bills
  for each row when (new.bill_type = 'umkm_ad' and old.status is distinct from new.status)
  execute function private.ad_bill_guard();

-- After: paid starts the ad (and books the income); a cancelled paid bill stops it.
create function private.ad_bill_status_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ad public.business_ads;
  v_today date;
  v_start date;
  v_end date;
  v_status text;
  v_pay public.payments;
  v_account uuid;
  v_unit_label text;
  v_title text;
begin
  select * into v_ad from public.business_ads where id = new.ad_id for update;
  if v_ad.id is null then
    return null;
  end if;

  if new.status = 'cancelled' and old.status = 'paid' then
    if v_ad.status in ('scheduled', 'active') then
      update public.business_ads set status = 'cancelled' where id = v_ad.id;
    end if;
    return null;
  end if;

  if new.status = 'paid' and old.status <> 'paid' then
    if v_ad.status <> 'awaiting_payment' then
      raise exception 'ads.invalid_status' using errcode = 'P0001';
    end if;
    v_today := private.estate_today(new.estate_id);
    if v_ad.starts_on > v_today then
      v_status := 'scheduled';
      v_start := v_ad.starts_on;
      v_end := v_ad.ends_on;
    else
      -- Paid after the planned start: it starts today and still runs every paid day.
      v_status := 'active';
      v_start := v_today;
      v_end := v_today + (v_ad.days - 1);
    end if;
    update public.business_ads set status = v_status, starts_on = v_start, ends_on = v_end where id = v_ad.id;

    -- Income under the "Iklan UMKM" category (the payment functions only map IPL, levy and rental).
    select p.* into v_pay
    from public.payment_allocations pa join public.payments p on p.id = pa.payment_id
    where pa.bill_id = new.id and p.status in ('approved', 'pending')
    order by p.created_at desc limit 1;
    if v_pay.id is not null then
      select coalesce(v_pay.cash_account_id, es.default_payment_cash_account_id,
        (select ca.id from public.cash_accounts ca where ca.estate_id = new.estate_id and ca.is_active
         order by ca.is_payment_destination desc, ca.created_at asc limit 1))
      into v_account
      from public.estate_settings es where es.estate_id = new.estate_id;
      select label into v_unit_label from public.units where id = new.unit_id;
      insert into public.cash_transactions (
        estate_id, cash_account_id, category_id, direction, amount, trx_date,
        description, payment_id, status, is_reclassification, created_by
      )
      select new.estate_id, v_account, cc.id, 'in', new.amount,
        coalesce(v_pay.transfer_date, v_today), 'Pembayaran IKLAN UMKM rumah ' || v_unit_label,
        v_pay.id, 'posted', false, auth.uid()
      from public.cash_categories cc
      where cc.estate_id = new.estate_id and cc.code = 'umkm_ad';
    end if;

    v_title := case when v_status = 'scheduled'
      then 'Iklan terjadwal: ' || v_ad.title
      else 'Iklan mulai tayang: ' || v_ad.title end;
    perform private.notify_users(new.estate_id, array[v_ad.owner_id], 'umkm_ad', v_title,
      'Tayang ' || to_char(v_start, 'DD/MM/YYYY') || ' sampai ' || to_char(v_end, 'DD/MM/YYYY') || '.',
      '/umkm/' || v_ad.business_id::text, jsonb_build_object('ad_id', v_ad.id), 'normal', true);
  end if;
  return null;
end;
$$;
create trigger ad_bill_status_changed after update of status on public.bills
  for each row when (new.bill_type = 'umkm_ad' and old.status is distinct from new.status)
  execute function private.ad_bill_status_changed();
revoke all on function private.ad_bill_guard(), private.ad_bill_status_changed() from public, anon, authenticated;

-- 6. The house deposit never pays an ad bill: its cash entries (the reclassification pair) are only defined for the
-- other bill types. Same function as in 20261210002300_billing_engine.sql with that one condition added.
create or replace function public.apply_unit_credits(p_unit_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := auth.uid();
  v_caller_estate uuid;
  v_unit record;
  v_credit bigint;
  v_bill public.bills;
  v_default_acc uuid;
  v_cat_dep_out uuid;
  v_cat_in uuid;
  v_pay_id uuid;
  v_paid_count integer := 0;
  v_trx_date date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if v_caller is not null then
    v_caller_estate := private.estate_id();
    if v_caller_estate is null then
      raise exception 'common.forbidden' using errcode = '42501';
    end if;
    if not private.aal2() then
      raise exception 'auth.mfa_required' using errcode = '42501';
    end if;
    if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
      raise exception 'finance.insufficient_permission' using errcode = '42501';
    end if;
  end if;

  for v_unit in
    select u.id, u.estate_id, u.rt_id
    from public.units u
    where (p_unit_id is null or u.id = p_unit_id)
      and (v_caller is null or u.estate_id = v_caller_estate)
      and exists (
        select 1 from public.unit_credits uc
        where uc.unit_id = u.id
      )
    order by u.estate_id, u.id
  loop
    perform 1 from public.units where id = v_unit.id for update;

    select coalesce(sum(amount), 0)::bigint into v_credit
    from public.unit_credits
    where unit_id = v_unit.id;

    if v_credit <= 0 then
      continue;
    end if;

    select coalesce(
      es.default_payment_cash_account_id,
      (select id from public.cash_accounts where estate_id = v_unit.estate_id and is_active = true order by is_payment_destination desc, created_at asc limit 1)
    ) into v_default_acc
    from public.estate_settings es
    where es.estate_id = v_unit.estate_id;

    if v_default_acc is null then
      continue;
    end if;

    select id into v_cat_dep_out
    from public.cash_categories
    where estate_id = v_unit.estate_id and code = 'unit_deposit_out';

    for v_bill in
      select *
      from public.bills
      where unit_id = v_unit.id
        and status = 'unpaid'
        and amount > 0
        and bill_type <> 'umkm_ad'
      order by coalesce(period, due_date) asc, created_at asc
      for update
    loop
      exit when v_credit < v_bill.amount;

      select id into v_cat_in
      from public.cash_categories
      where estate_id = v_unit.estate_id
        and code = case v_bill.bill_type
          when 'ipl' then 'ipl'
          when 'levy' then 'levy'
          when 'asset_rental' then 'asset_rental'
        end;

      insert into public.payments (
        estate_id, unit_id, rt_id, submitted_by, method, amount,
        cash_account_id, status, reviewed_by, reviewed_at, note
      ) values (
        v_unit.estate_id, v_unit.id, v_unit.rt_id, null, 'credit', v_bill.amount,
        v_default_acc, 'approved', v_caller, now(), 'Pemakaian saldo deposit rumah otomatis'
      ) returning id into v_pay_id;

      insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
      values (v_unit.estate_id, v_pay_id, v_bill.id, v_bill.amount);

      update public.bills
      set status = 'paid',
          paid_at = now(),
          updated_at = now()
      where id = v_bill.id;

      insert into public.unit_credits (
        estate_id, unit_id, amount, applied_payment_id, note, created_by
      ) values (
        v_unit.estate_id, v_unit.id, -v_bill.amount, v_pay_id,
        'Pemakaian deposit untuk ' || coalesce(to_char(v_bill.period, 'YYYY-MM'), v_bill.bill_type::text),
        v_caller
      );

      perform private.issue_receipt_for_payment(v_pay_id, v_caller);

      if v_cat_dep_out is not null and v_cat_in is not null then
        insert into public.cash_transactions (
          estate_id, cash_account_id, category_id, direction, amount, trx_date,
          description, payment_id, status, is_reclassification, created_by
        ) values
          (
            v_unit.estate_id, v_default_acc, v_cat_dep_out, 'out', v_bill.amount, v_trx_date,
            'Reklasifikasi pemakaian deposit tagihan rumah', v_pay_id, 'posted', true, v_caller
          ),
          (
            v_unit.estate_id, v_default_acc, v_cat_in, 'in', v_bill.amount, v_trx_date,
            'Pelunasan IPL dari saldo deposit rumah', v_pay_id, 'posted', true, v_caller
          );
      end if;

      v_credit := v_credit - v_bill.amount;
      v_paid_count := v_paid_count + 1;
    end loop;
  end loop;

  return v_paid_count;
end;
$$;
revoke execute on function public.apply_unit_credits(uuid) from public, anon;
grant execute on function public.apply_unit_credits(uuid) to authenticated;
