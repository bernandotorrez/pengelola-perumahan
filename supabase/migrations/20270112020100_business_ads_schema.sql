-- Migration 20270112020100: schema for paid UMKM advertisements (D62, T3.20).
-- An ad is paid through an ordinary bill of type umkm_ad, so transfer proof, treasurer verification, receipts and
-- the cash book all work as they do for IPL. The RPCs that create, moderate and run ads come in T3.21/T3.22;
-- nothing here changes behaviour until an estate switches advertising on.

-- 1. Ads. Writers: SECURITY DEFINER functions only (no write policy, no write grant).
create table public.business_ads (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  business_id uuid not null,
  owner_id uuid not null references auth.users(id),
  title text not null check (char_length(btrim(title)) between 1 and 60),
  body text not null check (char_length(btrim(body)) between 1 and 140),
  image_path text,
  requested_start date not null,
  days smallint not null check (days between 1 and 365),
  with_push boolean not null default false,
  price_per_day bigint not null default 0 check (price_per_day >= 0),
  push_price bigint not null default 0 check (push_price >= 0),
  total_amount bigint check (total_amount >= 0),          -- locked when the ad is approved
  status text not null default 'draft' check (status in (
    'draft', 'pending_review', 'rejected', 'awaiting_payment', 'scheduled', 'active', 'ended', 'expired', 'cancelled'
  )),
  starts_on date,
  ends_on date,
  pushed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  bill_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (estate_id, business_id) references public.businesses(estate_id, id),
  check (status <> 'rejected' or char_length(btrim(coalesce(rejection_reason, ''))) between 1 and 500),
  check (status not in ('awaiting_payment', 'scheduled', 'active', 'ended') or total_amount is not null),
  check (total_amount is null
    or total_amount = days::bigint * price_per_day + case when with_push then push_price else 0 end),
  check ((starts_on is null) = (ends_on is null)),
  check (ends_on is null or ends_on >= starts_on),
  check (status not in ('scheduled', 'active', 'ended') or starts_on is not null)
);
create index business_ads_estate_status_idx on public.business_ads (estate_id, status);
create index business_ads_business_idx on public.business_ads (estate_id, business_id);
create index business_ads_owner_idx on public.business_ads (owner_id);
create index business_ads_reviewed_by_idx on public.business_ads (reviewed_by) where reviewed_by is not null;
create index business_ads_bill_idx on public.business_ads (bill_id) where bill_id is not null;
-- Capacity checks and the daily run look at ads that hold a slot (approved ads hold their days while awaiting payment).
create index business_ads_slots_idx on public.business_ads (estate_id, starts_on, ends_on)
  where status in ('awaiting_payment', 'scheduled', 'active');

alter table public.business_ads enable row level security;
alter table public.business_ads force row level security;
revoke all on table public.business_ads from anon, authenticated;
grant select on table public.business_ads to authenticated;

-- Owner: own ads. Moderators (MFA) and the treasurer/system admin: every ad of the estate. Residents: ads that are
-- live right now, and only while the business itself is still listed (the businesses policy applies in the subquery).
create policy business_ads_select on public.business_ads
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      (owner_id = (select auth.uid()) and (select private.is_business_resident()))
      or (select private.is_business_moderator())
      or (select private.has_any_role(array['bendahara', 'super_admin']))
      or (
        status = 'active'
        and (select private.is_business_resident())
        and exists (
          select 1 from public.businesses b
          where (b.estate_id, b.id) = (business_ads.estate_id, business_ads.business_id) and b.status = 'active'
        )
      )
    )
  );

create trigger set_updated_at before update on public.business_ads
  for each row execute function private.set_updated_at();
create trigger prevent_delete before delete on public.business_ads
  for each row execute function private.prevent_delete();
create trigger audit after insert or update on public.business_ads
  for each row execute function private.audit_row();

-- 2. The bill that charges an ad. Both sides are keyed, so the two foreign keys are added after both tables exist.
alter table public.bills add column ad_id uuid references public.business_ads(id);
alter table public.business_ads
  add constraint business_ads_bill_fk foreign key (bill_id) references public.bills(id);
alter table public.bills
  add constraint bills_ad_requires_ad_id check (bill_type <> 'umkm_ad' or ad_id is not null);
create unique index bills_umkm_ad_uidx on public.bills (ad_id)
  where bill_type = 'umkm_ad' and status <> 'cancelled';
create index bills_ad_idx on public.bills (ad_id) where ad_id is not null;

-- 3. Estate settings: off by default, so existing estates behave exactly as before.
alter table public.estate_settings
  add column ad_enabled boolean not null default false,
  add column ad_price_per_day bigint not null default 0 check (ad_price_per_day >= 0),
  add column ad_push_price bigint not null default 0 check (ad_push_price >= 0),
  add column ad_min_days smallint not null default 1 check (ad_min_days between 1 and 365),
  add column ad_max_days smallint not null default 30 check (ad_max_days between 1 and 365),
  add column ad_max_concurrent smallint not null default 5 check (ad_max_concurrent between 1 and 50),
  add column ad_payment_due_days smallint not null default 3 check (ad_payment_due_days between 1 and 30),
  add constraint estate_settings_ad_days_range check (ad_min_days <= ad_max_days),
  add constraint estate_settings_ad_priced check (not ad_enabled or ad_price_per_day > 0);

-- Own RPC, not update_finance_settings: that function is rewritten whole by every change to it, and the pricing of
-- ads belongs to a different feature. Same guards: treasurer or system admin, fresh role, MFA.
create function public.update_ad_settings(p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_key text;
  v_lo numeric;
  v_hi numeric;
  v_enabled boolean;
  v_price bigint;
  v_push bigint;
  v_min smallint;
  v_max smallint;
  v_concurrent smallint;
  v_due smallint;
  v_current public.estate_settings;
begin
  if v_estate_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  -- Whole numbers only, inside the range; the JSON type is checked first so "abc" or 1.5 are invalid input, not casts.
  foreach v_key in array array['ad_price_per_day', 'ad_push_price', 'ad_min_days', 'ad_max_days',
                               'ad_max_concurrent', 'ad_payment_due_days'] loop
    if p_patch ? v_key then
      v_lo := 1;
      v_hi := 365;
      if v_key in ('ad_price_per_day', 'ad_push_price') then
        v_lo := 0;
        v_hi := 100000000;
      elsif v_key = 'ad_max_concurrent' then
        v_hi := 50;
      elsif v_key = 'ad_payment_due_days' then
        v_hi := 30;
      end if;
      if jsonb_typeof(p_patch -> v_key) <> 'number'
         or (p_patch ->> v_key)::numeric <> trunc((p_patch ->> v_key)::numeric)
         or (p_patch ->> v_key)::numeric < v_lo
         or (p_patch ->> v_key)::numeric > v_hi then
        raise exception 'common.invalid_input' using errcode = 'P0001';
      end if;
    end if;
  end loop;
  if p_patch ? 'ad_enabled' and jsonb_typeof(p_patch -> 'ad_enabled') <> 'boolean' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_current from public.estate_settings where estate_id = v_estate_id for update;
  if v_current.estate_id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  v_enabled := case when p_patch ? 'ad_enabled' then (p_patch ->> 'ad_enabled')::boolean else v_current.ad_enabled end;
  v_price := case when p_patch ? 'ad_price_per_day' then (p_patch ->> 'ad_price_per_day')::bigint else v_current.ad_price_per_day end;
  v_push := case when p_patch ? 'ad_push_price' then (p_patch ->> 'ad_push_price')::bigint else v_current.ad_push_price end;
  v_min := case when p_patch ? 'ad_min_days' then (p_patch ->> 'ad_min_days')::smallint else v_current.ad_min_days end;
  v_max := case when p_patch ? 'ad_max_days' then (p_patch ->> 'ad_max_days')::smallint else v_current.ad_max_days end;
  v_concurrent := case when p_patch ? 'ad_max_concurrent' then (p_patch ->> 'ad_max_concurrent')::smallint else v_current.ad_max_concurrent end;
  v_due := case when p_patch ? 'ad_payment_due_days' then (p_patch ->> 'ad_payment_due_days')::smallint else v_current.ad_payment_due_days end;

  -- The final values are compared, so a patch that names only one side of a rule is still checked.
  if v_min > v_max then
    raise exception 'ads.days_range_invalid' using errcode = 'P0001';
  end if;
  if v_enabled and v_price <= 0 then
    raise exception 'ads.price_required' using errcode = 'P0001';
  end if;

  update public.estate_settings
  set ad_enabled = v_enabled,
      ad_price_per_day = v_price,
      ad_push_price = v_push,
      ad_min_days = v_min,
      ad_max_days = v_max,
      ad_max_concurrent = v_concurrent,
      ad_payment_due_days = v_due,
      updated_at = now()
  where estate_id = v_estate_id;
end;
$$;
revoke execute on function public.update_ad_settings(jsonb) from public, anon;
grant execute on function public.update_ad_settings(jsonb) to authenticated;

-- 4. Cash category that books the income. Existing estates get it now; new estates through seed_estate_defaults.
insert into public.cash_categories (estate_id, direction, code, name, is_system, sort_order)
select e.id, 'in', 'umkm_ad', 'Iklan UMKM', true, 8
from public.estates e
on conflict (estate_id, code) where code is not null do nothing;

-- seed_estate_defaults as in 20261216010100, plus the Iklan UMKM category.
create or replace function private.seed_estate_defaults(p_estate_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.estate_settings (estate_id)
  values (p_estate_id)
  on conflict (estate_id) do nothing;

  insert into public.cash_categories (estate_id, direction, code, name, is_system, sort_order)
  select p_estate_id, c.direction::public.cash_direction, c.code, c.name, true, c.sort_order
  from (
    values
      ('in', 'ipl', 'Iuran Pengelolaan Lingkungan (IPL)', 1),
      ('in', 'levy', 'Iuran Insidental', 2),
      ('in', 'asset_rental', 'Sewa Aset & Fasilitas', 3),
      ('in', 'unit_deposit_in', 'Titipan / Kelebihan Bayar Warga', 4),
      ('in', 'transfer_in', 'Transfer Masuk Antar Kas', 5),
      ('in', 'donation', 'Sumbangan', 6),
      ('in', 'other_in', 'Pemasukan Lainnya', 7),
      ('in', 'umkm_ad', 'Iklan UMKM', 8),
      ('out', 'unit_deposit_out', 'Pemakaian Deposit Warga (Reklasifikasi)', 1),
      ('out', 'transfer_out', 'Transfer Keluar Antar Kas', 2),
      ('out', 'security_salary', 'Gaji Security', 3),
      ('out', 'cleaning', 'Kebersihan & Sampah', 4),
      ('out', 'utilities', 'Listrik & Air Fasum', 5),
      ('out', 'maintenance', 'Perbaikan & Perawatan', 6),
      ('out', 'events', 'Kegiatan Warga', 7),
      ('out', 'admin', 'Administrasi & Kesekretariatan', 8),
      ('out', 'social', 'Sosial (Duka / Sakit)', 9),
      ('out', 'other_out', 'Pengeluaran Lainnya', 10)
  ) as c(direction, code, name, sort_order)
  on conflict (estate_id, code) where code is not null do nothing;

  perform private.ensure_default_document_folders(p_estate_id);
end;
$$;
revoke all on function private.seed_estate_defaults(uuid) from public, anon, authenticated;
