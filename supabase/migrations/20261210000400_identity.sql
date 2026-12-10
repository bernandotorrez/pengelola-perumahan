-- Migration 000400: Identity, roles, households, residents, audit, job_runs, app_config (docs/04-database-schema.md §5-6)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  estate_id uuid references public.estates(id),
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text check (phone ~ '^62[0-9]{8,13}$'),
  avatar_path text,
  theme text not null default 'system' check (theme in ('system','light','dark')),
  text_scale numeric(4,3) not null default 1.0 check (text_scale in (1.0, 1.125, 1.25)),
  privacy_consent_version text,
  privacy_consent_at timestamptz,
  claims_version integer not null default 0,
  anonymized_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_estate_idx on public.profiles (estate_id);
alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  rt_id uuid references public.rts(id),
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  check (role <> 'ketua_rt' or rt_id is not null),
  check (rt_id is null or role = 'ketua_rt')
);
create unique index user_roles_active_uidx on public.user_roles
  (estate_id, user_id, role, coalesce(rt_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where revoked_at is null;
create index user_roles_user_idx on public.user_roles (user_id) where revoked_at is null;
create index user_roles_estate_role_idx on public.user_roles (estate_id, role) where revoked_at is null;
create index user_roles_rt_idx on public.user_roles (rt_id) where rt_id is not null;
alter table public.user_roles enable row level security;
revoke all on table public.user_roles from anon, authenticated;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),
  status public.household_status not null default 'pending_verification',
  occupancy public.household_occupancy not null,
  head_resident_id uuid,
  voting_delegate_resident_id uuid,
  kk_number_masked text,
  move_in_date date,
  move_out_date date,
  submitted_by uuid references auth.users(id),
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index households_unit_idx on public.households (unit_id);
create index households_estate_status_idx on public.households (estate_id, status);
create index households_rt_status_idx on public.households (rt_id, status);
create index households_unit_active_idx on public.households (unit_id, move_in_date) where status = 'verified';
create index households_submitted_by_idx on public.households (submitted_by);
alter table public.households enable row level security;
alter table public.households force row level security;
revoke all on table public.households from anon, authenticated;

create table public.residents (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  household_id uuid not null references public.households(id),
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null check (char_length(full_name) between 2 and 120),
  nickname text,
  relationship public.relationship not null,
  gender public.gender,
  birth_date date check (birth_date > '1900-01-01'),
  phone text check (phone ~ '^62[0-9]{8,13}$'),
  religion text,
  occupation text,
  residency_status public.residency_status not null default 'permanent',
  nik_masked text,
  is_active boolean not null default true,
  joined_at date,
  left_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index residents_household_idx on public.residents (household_id) where is_active;
create index residents_unit_idx on public.residents (unit_id) where is_active;
create index residents_estate_rt_idx on public.residents (estate_id, rt_id) where is_active;
create unique index residents_user_active_uidx on public.residents (user_id) where user_id is not null and is_active;
create index residents_name_trgm_idx on public.residents using gin (full_name extensions.gin_trgm_ops);
create unique index residents_one_head_uidx on public.residents (household_id) where relationship = 'head' and is_active;
alter table public.residents enable row level security;
alter table public.residents force row level security;
revoke all on table public.residents from anon, authenticated;

alter table public.households
  add constraint households_head_fk foreign key (head_resident_id) references public.residents(id) deferrable initially deferred,
  add constraint households_delegate_fk foreign key (voting_delegate_resident_id) references public.residents(id) deferrable initially deferred;
create index households_head_idx on public.households (head_resident_id);
create index households_delegate_idx on public.households (voting_delegate_resident_id);

create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  household_id uuid not null references public.households(id),
  resident_id uuid not null references public.residents(id),
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  used_by uuid references auth.users(id),
  revoked_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index household_invites_estate_idx on public.household_invites (estate_id);
create index household_invites_household_idx on public.household_invites (household_id);
create index household_invites_resident_idx on public.household_invites (resident_id);
alter table public.household_invites enable row level security;
revoke all on table public.household_invites from anon, authenticated;

create table private.resident_identities (
  resident_id uuid primary key references public.residents(id),
  nik_enc bytea not null,
  nik_hash text not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
create unique index resident_identities_hash_active_uidx on private.resident_identities (nik_hash) where is_active;

create table private.household_identities (
  household_id uuid primary key references public.households(id),
  kk_enc bytea not null,
  kk_hash text not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
create unique index household_identities_hash_active_uidx on private.household_identities (kk_hash) where is_active;

create table public.invite_attempts (
  id bigint generated always as identity primary key,
  user_id uuid,
  ip inet,
  success boolean not null,
  attempted_at timestamptz not null default now()
);
create index invite_attempts_user_time_idx on public.invite_attempts (user_id, attempted_at desc);
create index invite_attempts_ip_time_idx on public.invite_attempts (ip, attempted_at desc);
alter table public.invite_attempts enable row level security;
revoke all on table public.invite_attempts from anon, authenticated;

create table public.audit_logs (
  id bigint generated always as identity primary key,
  estate_id uuid,
  actor_id uuid,
  action text not null,
  table_name text,
  record_id uuid,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_estate_time_idx on public.audit_logs (estate_id, created_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);
alter table public.audit_logs enable row level security;
revoke all on table public.audit_logs from anon, authenticated;

create table public.job_runs (
  id bigint generated always as identity primary key,
  job_name text not null,
  estate_id uuid,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','success','failed')),
  rows_affected integer,
  error text
);
create index job_runs_name_time_idx on public.job_runs (job_name, started_at desc);
alter table public.job_runs enable row level security;
revoke all on table public.job_runs from anon, authenticated;

create table public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
revoke all on table public.app_config from anon, authenticated;
