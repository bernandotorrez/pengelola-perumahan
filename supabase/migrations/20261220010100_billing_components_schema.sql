-- Migration 20261220010100: IPL components, bill items and per-unit exemptions
-- (docs/superpowers/specs/2026-12-16-komponen-tarif-ipl-design.md §4)

create table public.billing_components (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  code text not null,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (estate_id, code)
);
create unique index billing_components_estate_name_uidx on public.billing_components (estate_id, lower(name));
alter table public.billing_components enable row level security;
revoke all on table public.billing_components from anon, authenticated;
grant select on table public.billing_components to authenticated;

-- Every existing estate starts with one component holding its current IPL rate.
insert into public.billing_components (estate_id, code, name, sort_order)
select id, 'ipl', 'IPL (belum dirinci)', 0 from public.estates;

alter table public.billing_rates add column component_id uuid references public.billing_components(id);
update public.billing_rates r
set component_id = c.id
from public.billing_components c
where c.estate_id = r.estate_id and c.code = 'ipl';
alter table public.billing_rates alter column component_id set not null;
alter table public.billing_rates drop constraint billing_rates_estate_id_bill_type_effective_from_key;
alter table public.billing_rates
  add constraint billing_rates_estate_component_from_key unique (estate_id, component_id, effective_from);
create index billing_rates_component_idx on public.billing_rates (component_id);

create table public.bill_items (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  bill_id uuid not null references public.bills(id),
  component_id uuid not null references public.billing_components(id),
  name text not null,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (bill_id, component_id)
);
create index bill_items_estate_idx on public.bill_items (estate_id);
create index bill_items_component_idx on public.bill_items (component_id);
alter table public.bill_items enable row level security;
revoke all on table public.bill_items from anon, authenticated;
grant select on table public.bill_items to authenticated;

create table public.unit_component_exemptions (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  component_id uuid not null references public.billing_components(id),
  valid_from date not null check (extract(day from valid_from) = 1),
  valid_until date check (valid_until is null or extract(day from valid_until) = 1),
  reason text not null check (char_length(btrim(reason)) >= 5),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  check (valid_until is null or valid_until >= valid_from)
);
create index unit_component_exemptions_estate_idx on public.unit_component_exemptions (estate_id);
create index unit_component_exemptions_unit_component_idx on public.unit_component_exemptions (unit_id, component_id);
create index unit_component_exemptions_component_idx on public.unit_component_exemptions (component_id);
alter table public.unit_component_exemptions enable row level security;
revoke all on table public.unit_component_exemptions from anon, authenticated;
grant select on table public.unit_component_exemptions to authenticated;

-- New estates receive the default component; rate inserts without a component use it.
create or replace function private.ensure_default_billing_component()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.billing_components (estate_id, code, name, sort_order)
  values (new.id, 'ipl', 'IPL (belum dirinci)', 0)
  on conflict (estate_id, code) do nothing;
  return new;
end;
$$;
revoke execute on function private.ensure_default_billing_component() from public, anon, authenticated;
create trigger billing_default_component after insert on public.estates
  for each row execute function private.ensure_default_billing_component();

create or replace function private.fill_billing_rate_component()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.component_id is null then
    select id into new.component_id
    from public.billing_components
    where estate_id = new.estate_id and code = 'ipl';

    if new.component_id is null then
      insert into public.billing_components (estate_id, code, name, sort_order)
      values (new.estate_id, 'ipl', 'IPL (belum dirinci)', 0)
      returning id into new.component_id;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.fill_billing_rate_component() from public, anon, authenticated;
create trigger billing_rate_fill_component before insert on public.billing_rates
  for each row execute function private.fill_billing_rate_component();

-- RLS (docs/05 §4)
create policy billing_components_select on public.billing_components
  for select to authenticated
  using (estate_id = (select private.estate_id()));

create policy unit_component_exemptions_select on public.unit_component_exemptions
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_any_role(array['bendahara','ketua_rw','super_admin']))
  );

create policy bill_items_select on public.bill_items
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and exists (select 1 from public.bills b where b.id = bill_id)
  );

create trigger audit after insert or update on public.billing_components for each row execute function private.audit_row();
create trigger audit after insert or update on public.unit_component_exemptions for each row execute function private.audit_row();
create trigger audit after insert or update on public.bill_items for each row execute function private.audit_row();

-- Financial data is never deleted (rule 8): void, revoke or deactivate instead.
create trigger prevent_delete before delete on public.billing_components for each row execute function private.prevent_delete();
create trigger prevent_delete before delete on public.bill_items for each row execute function private.prevent_delete();
create trigger prevent_delete before delete on public.unit_component_exemptions for each row execute function private.prevent_delete();
