-- Migration 010200: Vendor register, contacts and masked bank accounts (docs/01 F16 BR16.1, 04 §16, 05 §4, T4.04)

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category public.vendor_category not null,
  contact_name text check (char_length(contact_name) <= 120),
  phone text check (char_length(phone) <= 30),
  email text check (char_length(email) <= 200),
  address text check (char_length(address) <= 300),
  bank_account_masked text,
  status public.vendor_status not null default 'active',
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, id)
);
create index vendors_estate_cat_idx on public.vendors (estate_id, category) where status = 'active';
create index vendors_name_trgm_idx on public.vendors using gin (name extensions.gin_trgm_ops);
alter table public.cash_transactions
  add constraint cash_tx_vendor_fk foreign key (vendor_id) references public.vendors(id);

create trigger set_updated_at before update on public.vendors
  for each row execute function private.set_updated_at();
create trigger audit after insert or update on public.vendors
  for each row execute function private.audit_row();

alter table public.vendors enable row level security;
revoke all on public.vendors from public, anon, authenticated;
grant select on public.vendors to authenticated;
grant insert (id, estate_id, name, category, contact_name, phone, email, address, status, notes)
  on public.vendors to authenticated;
grant update (name, category, contact_name, phone, email, address, status, notes)
  on public.vendors to authenticated;

create policy vendors_read on public.vendors for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_board()));
create policy vendors_create on public.vendors for insert to authenticated
  with check (estate_id = (select private.estate_id()) and (select private.is_operations_manager()));
create policy vendors_edit on public.vendors for update to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_operations_manager()))
  with check (estate_id = (select private.estate_id()) and (select private.is_operations_manager()));

-- Bank details are kept in a separate table; only the finance roles can read them (05 §4, D34).
create table public.vendor_bank_accounts (
  vendor_id uuid primary key references public.vendors(id) on delete cascade,
  estate_id uuid not null references public.estates(id),
  bank_name text not null check (char_length(btrim(bank_name)) between 2 and 60),
  account_number text not null check (account_number ~ '^[0-9]{5,30}$'),
  account_holder text not null check (char_length(btrim(account_holder)) between 2 and 100),
  updated_at timestamptz not null default now()
);
create index vendor_bank_accounts_estate_idx on public.vendor_bank_accounts (estate_id);

alter table public.vendor_bank_accounts enable row level security;
alter table public.vendor_bank_accounts force row level security;
revoke all on public.vendor_bank_accounts from public, anon, authenticated;
grant select on public.vendor_bank_accounts to authenticated;

create function private.can_read_vendor_bank()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.aal2() and (
    private.has_role_fresh('bendahara') or private.has_role_fresh('ketua_rw')
    or private.has_role_fresh('super_admin')
  )
$$;

create policy vendor_bank_accounts_read on public.vendor_bank_accounts for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.can_read_vendor_bank()));

-- Write-only for the secretary: she can type the account in but never read it back.
create function public.set_vendor_bank_account(
  p_vendor_id uuid, p_bank_name text, p_account_number text, p_account_holder text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_bank text := btrim(p_bank_name);
  v_number text := regexp_replace(coalesce(p_account_number, ''), '[\s-]', '', 'g');
  v_holder text := btrim(p_account_holder);
begin
  if v_estate is null or auth.uid() is null or not private.aal2() or not (
    private.has_role_fresh('sekretaris') or private.has_role_fresh('super_admin')
    or private.has_role_fresh('bendahara')
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  perform 1 from public.vendors where id = p_vendor_id and estate_id = v_estate for update;
  if not found then raise exception 'common.not_found'; end if;

  if p_bank_name is null and p_account_number is null and p_account_holder is null then
    delete from public.vendor_bank_accounts where vendor_id = p_vendor_id and estate_id = v_estate;
    update public.vendors set bank_account_masked = null where id = p_vendor_id and estate_id = v_estate;
    return;
  end if;

  if char_length(v_bank) not between 2 and 60 or v_number !~ '^[0-9]{5,30}$'
    or char_length(v_holder) not between 2 and 100 then
    raise exception 'vendors.invalid_bank_account';
  end if;

  insert into public.vendor_bank_accounts (vendor_id, estate_id, bank_name, account_number, account_holder)
  values (p_vendor_id, v_estate, v_bank, v_number, v_holder)
  on conflict (vendor_id) do update set bank_name = excluded.bank_name,
    account_number = excluded.account_number, account_holder = excluded.account_holder, updated_at = now();
  update public.vendors set bank_account_masked = v_bank || ' ' || repeat('•', 4) || right(v_number, 4)
    where id = p_vendor_id and estate_id = v_estate;
end;
$$;

revoke all on function private.can_read_vendor_bank(),
  public.set_vendor_bank_account(uuid, text, text, text) from public, anon, authenticated;
grant execute on function private.can_read_vendor_bank(),
  public.set_vendor_bank_account(uuid, text, text, text) to authenticated;
