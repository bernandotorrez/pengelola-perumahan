-- Migration 000300: Core estate structure tables (docs/04-database-schema.md §4)
create table public.estates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  short_code text not null unique check (short_code ~ '^[A-Z0-9]{2,8}$'),
  address text,
  city text,
  timezone text not null default 'Asia/Jakarta',
  logo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.estates enable row level security;
revoke all on table public.estates from anon, authenticated;

create table public.estate_settings (
  estate_id uuid primary key references public.estates(id) on delete cascade,
  ipl_due_day smallint not null default 10 check (ipl_due_day between 1 and 28),
  unique_code_enabled boolean not null default false,
  late_fee_enabled boolean not null default false,
  late_fee_amount bigint not null default 0 check (late_fee_amount >= 0),
  expense_approval_threshold bigint not null default 2000000,
  voting_right public.voting_right not null default 'occupant',
  panic_neighbor_delay_seconds smallint not null default 10 check (panic_neighbor_delay_seconds between 0 and 60),
  panic_escalation_seconds smallint not null default 60 check (panic_escalation_seconds between 30 and 300),
  panic_max_per_hour smallint not null default 3,
  security_post_phone text,
  visitor_host_timeout_seconds smallint not null default 180,
  default_payment_cash_account_id uuid, -- FK added in finance migration T1.13
  privacy_policy_version text not null default '2026-12-v1',
  updated_at timestamptz not null default now()
);
alter table public.estate_settings enable row level security;
revoke all on table public.estate_settings from anon, authenticated;

create table public.rts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  number smallint not null check (number between 1 and 99),
  name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, number)
);
alter table public.rts enable row level security;
revoke all on table public.rts from anon, authenticated;

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  rt_id uuid not null references public.rts(id),
  code text not null check (code ~ '^[A-Z0-9]{1,6}$'),
  name text,
  map_image_path text,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, code)
);
create index blocks_rt_id_idx on public.blocks (rt_id);
alter table public.blocks enable row level security;
revoke all on table public.blocks from anon, authenticated;

create table public.units (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  block_id uuid not null references public.blocks(id),
  rt_id uuid not null references public.rts(id),
  number text not null check (number ~ '^[0-9]{1,4}[A-Z]?$'),
  label text not null,
  occupancy_status public.occupancy_status not null default 'owner_occupied',
  is_billable boolean not null default true,
  billing_party public.billing_party not null default 'owner',
  invite_code_hash text,
  invite_code_created_at timestamptz,
  map_x numeric(6,2),
  map_y numeric(6,2),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, label),
  unique (block_id, number)
);
create index units_estate_rt_idx on public.units (estate_id, rt_id);
create index units_rt_id_idx on public.units (rt_id);
create unique index units_invite_code_hash_uidx on public.units (invite_code_hash) where invite_code_hash is not null;
create index units_label_trgm_idx on public.units using gin (label extensions.gin_trgm_ops);
alter table public.units enable row level security;
revoke all on table public.units from anon, authenticated;

create table public.unit_owners (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  full_name text not null,
  phone text,
  email text,
  user_id uuid references auth.users(id),
  is_primary boolean not null default true,
  since date,
  until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index unit_owners_estate_idx on public.unit_owners (estate_id);
create index unit_owners_unit_idx on public.unit_owners (unit_id) where until is null;
create index unit_owners_user_idx on public.unit_owners (user_id) where user_id is not null;
alter table public.unit_owners enable row level security;
revoke all on table public.unit_owners from anon, authenticated;
