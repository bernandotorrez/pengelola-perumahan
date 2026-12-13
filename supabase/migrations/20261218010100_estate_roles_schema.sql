-- Per-estate RBAC customisation (D43), part 1: tables.
--
-- System roles (enum app_role) stay the only thing RLS and RPCs check. A custom role ("peran kustom") is a named
-- bundle of system roles; assigning it MATERIALISES ordinary user_roles rows tagged with the custom role, so every
-- policy, RPC and the claims hook keep working unchanged. Page denies narrow what the UI shows; they are not RLS.
-- Nothing here is writable by the API: every change goes through the security definer RPCs in the next migrations.

-- A bundle holds 1..6 distinct system roles that an estate admin may hand out. super_admin is excluded (no privilege
-- escalation through bundles); `warga` is derived and not part of the enum at all.
create function private.estate_role_bundle_valid(p_roles public.app_role[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_roles is not null
    and cardinality(p_roles) between 1 and 6
    and p_roles <@ array['ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security','security']::public.app_role[]
    and cardinality(p_roles) = (select count(distinct r) from unnest(p_roles) as r),
    false
  )
$$;

create table public.estate_roles (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (char_length(name) between 2 and 60 and name = btrim(name)),
  description text check (description is null or char_length(description) between 1 and 300),
  base_roles public.app_role[] not null check (private.estate_role_bundle_valid(base_roles)),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, estate_id)
);
create unique index estate_roles_name_uidx on public.estate_roles (estate_id, lower(name));
create trigger set_updated_at before update on public.estate_roles
  for each row execute function private.set_updated_at();
alter table public.estate_roles enable row level security;
revoke all on table public.estate_roles from anon, authenticated;
grant select on public.estate_roles to authenticated;
create policy estate_roles_select on public.estate_roles for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_role_fresh('super_admin'))
    and (select private.aal2())
  );

-- Who holds which custom role. This is the source of truth for the materialised user_roles rows, and the only way to
-- keep two custom roles that share a base role from revoking each other's rows.
create table public.estate_role_assignments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  estate_role_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  rt_id uuid references public.rts(id),
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  unique (estate_role_id, user_id),
  foreign key (estate_role_id, estate_id) references public.estate_roles (id, estate_id) on delete cascade
);
create index estate_role_assignments_estate_idx on public.estate_role_assignments (estate_id);
create index estate_role_assignments_user_idx on public.estate_role_assignments (user_id);
create index estate_role_assignments_rt_idx on public.estate_role_assignments (rt_id) where rt_id is not null;
alter table public.estate_role_assignments enable row level security;
revoke all on table public.estate_role_assignments from anon, authenticated;
grant select on public.estate_role_assignments to authenticated;
create policy estate_role_assignments_select on public.estate_role_assignments for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_role_fresh('super_admin'))
    and (select private.aal2())
  );

-- Narrow-only page access: a (role, path) pair listed here is hidden from that role in this estate's UI.
-- It never grants anything and it is not data protection: RLS still decides what a role can read or write.
create table public.estate_page_denies (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  role public.app_role not null check (role <> 'super_admin'),
  path text not null check (
    path ~ '^/admin(/[a-z0-9-]+)*$'
    and char_length(path) <= 120
    and path not in ('/admin', '/admin/pengaturan/peran')
  ),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (estate_id, role, path)
);
alter table public.estate_page_denies enable row level security;
revoke all on table public.estate_page_denies from anon, authenticated;
grant select on public.estate_page_denies to authenticated;
create policy estate_page_denies_select on public.estate_page_denies for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_role_fresh('super_admin'))
    and (select private.aal2())
  );

-- Rows that a custom role materialised carry its id. The composite key keeps a tag inside its own estate.
alter table public.user_roles
  add column source_estate_role_id uuid,
  add constraint user_roles_source_estate_role_fk
    foreign key (source_estate_role_id, estate_id) references public.estate_roles (id, estate_id) on delete restrict;
create index user_roles_source_idx on public.user_roles (source_estate_role_id) where source_estate_role_id is not null;
