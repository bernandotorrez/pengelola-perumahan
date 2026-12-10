-- Migration 001000: Notifications, device tokens, preferences, and private runtime helpers (docs/04 §6, 07 §5-6 & §8)

create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  estate_id uuid references public.estates(id),
  token text not null unique,
  platform public.device_platform not null,
  app_version text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  disabled_at timestamptz
);
create index device_tokens_user_idx on public.device_tokens (user_id) where disabled_at is null;
alter table public.device_tokens enable row level security;
revoke all on table public.device_tokens from anon, authenticated;
grant select, insert, update, delete on table public.device_tokens to authenticated;

create policy device_tokens_self on public.device_tokens
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  title text not null,
  body text not null,
  link text,
  data jsonb not null default '{}',
  priority text not null default 'normal' check (priority in ('normal','high','critical')),
  read_at timestamptz,
  push_requested boolean not null default true,
  push_sent_at timestamptz,
  push_error text,
  created_at timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc, id);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_estate_idx on public.notifications (estate_id);
alter table public.notifications enable row level security;
alter table public.notifications force row level security;
revoke all on table public.notifications from anon, authenticated;
grant select on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;

create policy notifications_select_self on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_update_read_self on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table public.notification_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  push_enabled boolean not null default true,
  primary key (user_id, category),
  check (category not in ('panic','billing') or push_enabled)
);
alter table public.notification_preferences enable row level security;
revoke all on table public.notification_preferences from anon, authenticated;
grant select, insert, update, delete on table public.notification_preferences to authenticated;

create policy notification_preferences_self on public.notification_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Additional private runtime helper tables (docs/07-api-backend.md §8)
create table if not exists private.idempotency_keys (
  key uuid primary key,
  user_id uuid not null,
  rpc text not null,
  result jsonb,
  created_at timestamptz not null default now()
);

create table if not exists private.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 1,
  primary key (key, window_start)
);

create table if not exists private.sent_reminders (
  entity_id uuid not null,
  user_id uuid not null,
  kind text not null,
  sent_at timestamptz not null default now(),
  primary key (entity_id, user_id, kind)
);

-- Enable Postgres Changes Realtime on notifications (filtered by user_id on client)
alter publication supabase_realtime add table public.notifications;

-- Internal fanout helper: inserts in-app notifications respecting user push preferences
create or replace function private.notify_users(
  p_estate_id uuid,
  p_user_ids uuid[],
  p_category text,
  p_title text,
  p_body text,
  p_link text default null,
  p_data jsonb default '{}'::jsonb,
  p_priority text default 'normal',
  p_send_push boolean default true
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_push boolean;
  v_count integer := 0;
begin
  if p_estate_id is null or p_user_ids is null or array_length(p_user_ids, 1) is null then
    return 0;
  end if;

  for v_uid in
    select distinct u_id
    from unnest(p_user_ids) as u_id
    where u_id is not null
  loop
    select coalesce(
      (
        select case
          when p_category in ('panic', 'billing') then true
          else np.push_enabled
        end
        from public.notification_preferences np
        where np.user_id = v_uid
          and np.category = p_category
      ),
      true
    ) into v_push;

    insert into public.notifications (
      estate_id,
      user_id,
      category,
      title,
      body,
      link,
      data,
      priority,
      push_requested
    ) values (
      p_estate_id,
      v_uid,
      p_category,
      p_title,
      p_body,
      p_link,
      coalesce(p_data, '{}'::jsonb),
      case when p_priority in ('normal', 'high', 'critical') then p_priority else 'normal' end,
      coalesce(p_send_push, true) and v_push
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- RPCs for authenticated users to mark notifications read
create or replace function public.mark_notification_read(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  update public.notifications
  set read_at = coalesce(read_at, now())
  where id = p_id
    and user_id = auth.uid();
end;
$$;
revoke execute on function public.mark_notification_read(uuid) from public, anon;
grant execute on function public.mark_notification_read(uuid) to authenticated;

create or replace function public.mark_all_notifications_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  update public.notifications
  set read_at = now()
  where user_id = auth.uid()
    and read_at is null;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;
revoke execute on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- Update handle_new_user or upsert preference helper? Keep notification prefs opt-out (default true).
