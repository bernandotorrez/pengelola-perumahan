-- Migration 001900: Announcements, in_audience helper, auto-unpin >3 trigger, read stats & bucket (docs/04 §12 & §20, 05 §4 & §6, 07 §2.5, T1.11)

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  author_id uuid not null references auth.users(id) default auth.uid(),
  title text not null check (char_length(title) between 3 and 120),
  body_md text not null check (char_length(body_md) <= 20000),
  category public.announcement_category not null default 'general',
  audience_type public.audience_type not null default 'all',
  audience_rt_ids uuid[] not null default '{}',
  audience_block_ids uuid[] not null default '{}',
  audience_roles public.app_role[] not null default '{}',
  attachment_paths text[] not null default '{}' check (cardinality(attachment_paths) <= 5),
  is_pinned boolean not null default false,
  pinned_at timestamptz,
  send_push boolean not null default true,
  status public.publish_status not null default 'draft',
  publish_at timestamptz,
  published_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (audience_type <> 'rts' or cardinality(audience_rt_ids) > 0),
  check (audience_type <> 'blocks' or cardinality(audience_block_ids) > 0),
  check (audience_type <> 'roles' or cardinality(audience_roles) > 0)
);
create index announcements_feed_idx on public.announcements (estate_id, published_at desc) where status = 'published';
create index announcements_scheduled_idx on public.announcements (publish_at) where status = 'scheduled';
create index announcements_pinned_idx on public.announcements (estate_id) where is_pinned and status = 'published';
create index announcements_rt_gin on public.announcements using gin (audience_rt_ids);
create index announcements_block_gin on public.announcements using gin (audience_block_ids);
create index announcements_author_idx on public.announcements (author_id);
alter table public.announcements enable row level security;
revoke all on table public.announcements from anon, authenticated;
grant select, insert, update on table public.announcements to authenticated;

create trigger set_updated_at before update on public.announcements for each row execute function private.set_updated_at();

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  estate_id uuid not null references public.estates(id),
  read_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
create index announcement_reads_user_idx on public.announcement_reads (user_id);
alter table public.announcement_reads enable row level security;
revoke all on table public.announcement_reads from anon, authenticated;
grant select, insert on table public.announcement_reads to authenticated;

-- Canonical audience helper per docs/05-security.md §4 (reused by announcements & Fase 3 events)
create or replace function private.in_audience(
  t public.audience_type,
  rts uuid[],
  blocks uuid[],
  roles public.app_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case t
    when 'all'    then true
    when 'rts'    then exists (
                         select 1 from public.units u
                         where u.id = any(private.my_occupied_unit_ids())
                           and u.rt_id = any(rts)
                       )
                       or (private.rt_scopes() && rts)
    when 'blocks' then exists (
                         select 1 from public.units u
                         where u.id = any(private.my_occupied_unit_ids())
                           and u.block_id = any(blocks)
                       )
    when 'roles'  then coalesce((select auth.jwt()) -> 'roles', '[]'::jsonb) ?| (roles::text[])
  end
$$;

-- Fill pinned_at timestamp automatically when pinned
create or replace function private.announcement_set_pinned_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_pinned then
    new.pinned_at := coalesce(new.pinned_at, now());
  else
    new.pinned_at := null;
  end if;
  return new;
end;
$$;

create trigger announcements_set_pinned_at
  before insert or update of is_pinned on public.announcements
  for each row execute function private.announcement_set_pinned_at();

-- Automatically unpin oldest pinned published announcements beyond 3 (PRD BR08.5 & 04 §20)
create or replace function private.announcement_pin_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.is_pinned and new.status = 'published' then
    update public.announcements
    set is_pinned = false,
        pinned_at = null,
        updated_at = now()
    where id in (
      select id
      from public.announcements
      where estate_id = new.estate_id
        and is_pinned = true
        and status = 'published'
      order by pinned_at desc nulls last, published_at desc nulls last, created_at desc, id desc
      offset 3
    );
  end if;

  return new;
end;
$$;

create trigger pin_limit
  after insert or update of is_pinned, status on public.announcements
  for each row execute function private.announcement_pin_limit();

-- RLS Policies per docs/05-security.md §4 (no DELETE policy; use status = 'archived')
create policy announcements_select on public.announcements
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      author_id = (select auth.uid())
      or (select private.has_any_role(array['super_admin','ketua_rw','sekretaris']))
      or (
        status = 'published'
        and (expires_at is null or expires_at > now())
        and private.in_audience(audience_type, audience_rt_ids, audience_block_ids, audience_roles)
      )
    )
  );

create policy announcements_insert on public.announcements
  for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (
      (select private.has_any_role(array['super_admin','ketua_rw','sekretaris']))
      or (
        (select private.has_role('ketua_rt'))
        and audience_type = 'rts'
        and audience_rt_ids <@ (select private.rt_scopes())::uuid[]
      )
      or (
        (select private.has_role('koordinator_security'))
        and category = 'security'
      )
    )
  );

create policy announcements_update on public.announcements
  for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (
      (select private.has_any_role(array['super_admin','ketua_rw','sekretaris']))
      or (
        author_id = (select auth.uid())
        and (
          (select private.has_role('ketua_rt'))
          or ((select private.has_role('koordinator_security')) and category = 'security')
        )
      )
    )
  )
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (
      (select private.has_any_role(array['super_admin','ketua_rw','sekretaris']))
      or (
        (select private.has_role('ketua_rt'))
        and audience_type = 'rts'
        and audience_rt_ids <@ (select private.rt_scopes())::uuid[]
      )
      or (
        (select private.has_role('koordinator_security'))
        and category = 'security'
      )
    )
  );

create policy announcement_reads_select on public.announcement_reads
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      user_id = (select auth.uid())
      or (select private.has_any_role(array['super_admin','ketua_rw','sekretaris']))
    )
  );

create policy announcement_reads_insert on public.announcement_reads
  for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and user_id = (select auth.uid())
    and exists (
      select 1 from public.announcements a
      where a.id = announcement_id
        and a.estate_id = estate_id
        and a.status = 'published'
    )
  );

create or replace function private.resolve_announcement_user_ids(p_ann public.announcements)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct u_id), '{}'::uuid[])
  from (
    select p.id as u_id
    from public.profiles p
    where p.estate_id = p_ann.estate_id
      and p.anonymized_at is null
      and (
        p_ann.audience_type = 'all'
        or (
          p_ann.audience_type = 'rts' and exists (
            select 1 from public.residents r
            join public.households h on h.id = r.household_id
            where r.user_id = p.id and r.is_active and h.status = 'verified'
              and r.rt_id = any(p_ann.audience_rt_ids)
          )
        )
        or (
          p_ann.audience_type = 'blocks' and exists (
            select 1 from public.residents r
            join public.units u on u.id = r.unit_id
            join public.households h on h.id = r.household_id
            where r.user_id = p.id and r.is_active and h.status = 'verified'
              and u.block_id = any(p_ann.audience_block_ids)
          )
        )
        or (
          p_ann.audience_type = 'roles' and exists (
            select 1 from public.user_roles ur
            where ur.user_id = p.id and ur.estate_id = p_ann.estate_id
              and ur.revoked_at is null and ur.role = any(p_ann.audience_roles)
          )
        )
      )
  ) sub;
$$;

create or replace function public.publish_announcement(
  p_id uuid,
  p_publish_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ann public.announcements;
  v_uids uuid[];
begin
  select * into v_ann from public.announcements where id = p_id for update;
  if v_ann.id is null or v_ann.estate_id <> private.estate_id() then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (
    private.has_any_role(array['super_admin','ketua_rw','sekretaris'])
    or (
      v_ann.author_id = auth.uid()
      and (
        (
          private.has_role_fresh('ketua_rt')
          and v_ann.audience_type = 'rts'
          and v_ann.audience_rt_ids <@ private.rt_scopes()
        )
        or (
          private.has_role_fresh('koordinator_security')
          and v_ann.category = 'security'
        )
      )
    )
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if p_publish_at is not null and p_publish_at > now() then
    update public.announcements
    set status = 'scheduled',
        publish_at = p_publish_at,
        updated_at = now()
    where id = p_id;
    return;
  end if;

  update public.announcements
  set status = 'published',
      published_at = coalesce(published_at, now()),
      updated_at = now()
  where id = p_id;

  if v_ann.send_push or v_ann.category = 'emergency' then
    v_uids := private.resolve_announcement_user_ids(v_ann);
    perform private.notify_users(
      v_ann.estate_id,
      v_uids,
      'announcement',
      v_ann.title,
      left(regexp_replace(v_ann.body_md, '[#*_`>\[\]]', '', 'g'), 140),
      '/info/' || p_id::text,
      jsonb_build_object('announcement_id', p_id),
      case when v_ann.category = 'emergency' then 'high' else 'normal' end,
      true
    );
  end if;
end;
$$;
revoke execute on function public.publish_announcement(uuid, timestamptz) from public, anon;
grant execute on function public.publish_announcement(uuid, timestamptz) to authenticated;

create or replace function public.mark_announcement_read(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ann record;
begin
  if auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select id, estate_id, status into v_ann
  from public.announcements
  where id = p_id;

  if v_ann.id is null or v_ann.estate_id <> private.estate_id() or v_ann.status <> 'published' then
    return;
  end if;

  insert into public.announcement_reads (announcement_id, user_id, estate_id)
  values (p_id, auth.uid(), v_ann.estate_id)
  on conflict (announcement_id, user_id) do nothing;
end;
$$;
revoke execute on function public.mark_announcement_read(uuid) from public, anon;
grant execute on function public.mark_announcement_read(uuid) to authenticated;

create or replace function public.get_announcement_read_stats(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ann public.announcements;
  v_read_users integer;
  v_read_units integer;
  v_audience_units integer;
begin
  select * into v_ann from public.announcements where id = p_id;
  if v_ann.id is null or v_ann.estate_id <> private.estate_id() then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (
    v_ann.author_id = auth.uid()
    or private.has_any_role(array['super_admin','ketua_rw','sekretaris'])
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select count(*)::int into v_read_users
  from public.announcement_reads
  where announcement_id = p_id;

  select count(distinct r.unit_id)::int into v_read_units
  from public.announcement_reads ar
  join public.residents r on r.user_id = ar.user_id and r.is_active
  where ar.announcement_id = p_id;

  select count(*)::int into v_audience_units
  from public.units u
  where u.estate_id = v_ann.estate_id
    and (
      v_ann.audience_type = 'all'
      or (v_ann.audience_type = 'rts' and u.rt_id = any(v_ann.audience_rt_ids))
      or (v_ann.audience_type = 'blocks' and u.block_id = any(v_ann.audience_block_ids))
    );

  return jsonb_build_object(
    'read_users', coalesce(v_read_users, 0),
    'read_units', coalesce(v_read_units, 0),
    'audience_units', coalesce(v_audience_units, 0)
  );
end;
$$;
revoke execute on function public.get_announcement_read_stats(uuid) from public, anon;
grant execute on function public.get_announcement_read_stats(uuid) to authenticated;

-- Private storage bucket: announcement-files (10 MB, img/pdf)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'announcement-files',
  'announcement-files',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy announcement_files_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'announcement-files'
    and (storage.foldername(name))[1]::uuid = (select private.estate_id())
    and exists (
      select 1 from public.announcements a
      where a.id = (storage.foldername(name))[2]::uuid
    )
  );

create policy announcement_files_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'announcement-files'
    and (storage.foldername(name))[1]::uuid = (select private.estate_id())
    and (select private.aal2())
    and (
      (select private.has_any_role(array['super_admin','ketua_rw','sekretaris']))
      or (select private.has_role('ketua_rt'))
      or (select private.has_role('koordinator_security'))
    )
  );
