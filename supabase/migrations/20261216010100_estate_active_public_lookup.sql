-- Migration 20261216010100: multi-estate groundwork (T5.04, decisions D41/D42).
--   * estates.is_active / deactivated_at (inactive estates get no estate_id in their users' JWT)
--   * reserved subdomain labels enforced by a CHECK constraint
--   * estates UPDATE narrowed to the columns an estate admin may edit (slug is now a DNS name)
--   * public.get_estate_public(slug): the only thing anon may learn about an estate
--   * public.get_my_estate_slug(): where an authenticated user's estate lives
--   * private.seed_estate_defaults(): one place that seeds a fresh estate (scripts/seed-estate.sql and
--     platform_create_estate both call it)
--   (the claims hook change for inactive estates ships with the platform admin migration 20261216010200)

-- 1. Active flag ---------------------------------------------------------------------------------
alter table public.estates
  add column is_active boolean not null default true,
  add column deactivated_at timestamptz;

create function private.estates_active_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_active then
    new.deactivated_at := null;
  else
    new.deactivated_at := coalesce(case when tg_op = 'UPDATE' then old.deactivated_at end, now());
  end if;
  return new;
end;
$$;

create trigger estates_active_sync
  before insert or update of is_active on public.estates
  for each row execute function private.estates_active_sync();

-- 2. Reserved subdomain labels ---------------------------------------------------------------------
-- Apex-level names that must never resolve to a tenant. Kept in one function so the CHECK constraint and
-- platform_create_estate cannot drift apart.
create function private.reserved_estate_slugs()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['www', 'app', 'admin', 'api', 'platform', 'mail', 'static', 'assets', 'auth', 'supabase']::text[]
$$;

alter table public.estates
  add constraint estates_slug_not_reserved check (slug <> all (private.reserved_estate_slugs()));

-- 3. Estate admins may edit contact data only ------------------------------------------------------
-- slug is a DNS label and short_code prefixes receipt numbers; timezone drives every cron. None of them
-- may be changed by an estate admin through a direct PostgREST update. The UI edits the profile through
-- public.update_estate_contact; the platform console owns the rest.
revoke update on public.estates from authenticated;
grant update (name, address, city, logo_path) on public.estates to authenticated;

-- 4. Public lookup by subdomain ---------------------------------------------------------------------
create function public.get_estate_public(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('slug', e.slug, 'name', e.name, 'city', e.city, 'is_active', e.is_active)
  from public.estates e
  where e.slug = p_slug
    and p_slug ~ '^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$'
$$;

revoke all on function public.get_estate_public(text) from public;
grant execute on function public.get_estate_public(text) to anon, authenticated;

create function public.get_my_estate_slug()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  -- The claim is empty for users of an inactive estate, so fall back to the profile to still tell them where
  -- they belong (their estate subdomain shows the "estate inactive" state).
  select e.slug
  from public.estates e
  where auth.uid() is not null
    and e.id = coalesce(
      private.estate_id(),
      (select p.estate_id from public.profiles p where p.id = auth.uid())
    )
$$;

revoke all on function public.get_my_estate_slug() from public, anon;
grant execute on function public.get_my_estate_slug() to authenticated;

-- 5. Seeding a fresh estate ---------------------------------------------------------------------------
-- Idempotent. Everything a new estate needs before its first admin logs in: settings, the 17 system cash
-- categories (docs/04 BR for cash) and the default document folders. Billing rates, cash accounts and the
-- structure (RT/blocks/units) are entered by the estate's own officers. The security post and shifts are
-- seeded by the trigger on estates.
create function private.seed_estate_defaults(p_estate_id uuid)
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
