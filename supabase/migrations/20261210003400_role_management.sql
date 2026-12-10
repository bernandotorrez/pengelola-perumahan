create table private.staff_invites_pending (
  email text primary key,
  nonce uuid not null default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  inviter_id uuid not null references auth.users(id),
  full_name text not null,
  phone text,
  roles jsonb not null,
  expires_at timestamptz not null default now() + interval '15 minutes'
);
revoke all on private.staff_invites_pending from public, anon, authenticated;

create function private.lock_role_admin()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or not private.aal2() or not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  -- Serialize role changes and recheck authorization after waiting for the lock.
  perform 1 from public.estates where id = v_estate_id for update;
  if not found or not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  return v_estate_id;
end;
$$;

create function private.check_role_scope(p_estate_id uuid, p_role public.app_role, p_rt_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_role is null
    or (p_role = 'ketua_rt' and not exists (
      select 1 from public.rts where estate_id = p_estate_id and id = p_rt_id
    ))
    or (p_role <> 'ketua_rt' and p_rt_id is not null)
  then
    raise exception 'roles.invalid_scope' using errcode = '22023';
  end if;
end;
$$;

create function private.notify_role_change(p_estate_id uuid, p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.notify_users(
    p_estate_id, array[p_user_id], 'system', 'Peran Anda berubah',
    'Hak akses akun Anda diperbarui.', '/akun', '{"refresh_claims":true}'::jsonb, 'normal', false
  );
$$;

create function public.grant_role(p_user_id uuid, p_role public.app_role, p_rt_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
begin
  perform private.check_role_scope(v_estate_id, p_role, p_rt_id);
  if not exists (
    select 1 from public.profiles where id = p_user_id and estate_id = v_estate_id and anonymized_at is null
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  insert into public.user_roles (estate_id, user_id, role, rt_id, granted_by)
  values (v_estate_id, p_user_id, p_role, p_rt_id, auth.uid())
  on conflict do nothing;
  if found then
    perform private.notify_role_change(v_estate_id, p_user_id);
  end if;
end;
$$;

create function public.revoke_role(p_user_id uuid, p_role public.app_role, p_rt_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_assignment_id uuid;
begin
  perform private.check_role_scope(v_estate_id, p_role, p_rt_id);
  select id into v_assignment_id
    from public.user_roles
    where estate_id = v_estate_id and user_id = p_user_id and role = p_role
      and rt_id is not distinct from p_rt_id and revoked_at is null;
  if not found then
    return;
  end if;
  if p_role = 'super_admin' and not exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.estate_id = ur.estate_id
    where ur.estate_id = v_estate_id and ur.role = 'super_admin'
      and ur.revoked_at is null and ur.user_id <> p_user_id and p.anonymized_at is null
  ) then
    raise exception 'roles.last_super_admin' using errcode = 'P0001';
  end if;

  update public.user_roles set revoked_at = now(), revoked_by = auth.uid()
    where id = v_assignment_id and estate_id = v_estate_id;
  perform private.notify_role_change(v_estate_id, p_user_id);
end;
$$;

create function public.prepare_staff_invite(p_email text, p_full_name text, p_phone text, p_roles jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_email text := lower(trim(p_email));
  v_name text := trim(p_full_name);
  v_role record;
  v_nonce uuid;
begin
  if v_email is null or char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or v_name is null or char_length(v_name) not between 2 and 120
    or (p_phone is not null and p_phone !~ '^62[0-9]{8,13}$')
    or jsonb_typeof(p_roles) is distinct from 'array'
  then
    raise exception 'roles.invalid_invite' using errcode = '22023';
  end if;
  if jsonb_array_length(p_roles) not between 1 and 20 then
    raise exception 'roles.invalid_invite' using errcode = '22023';
  end if;

  for v_role in select * from jsonb_to_recordset(p_roles) as r(role public.app_role, rt_id uuid)
  loop
    perform private.check_role_scope(v_estate_id, v_role.role, v_role.rt_id);
  end loop;

  if exists (select 1 from auth.users where lower(email) = v_email and deleted_at is null) then
    raise exception 'roles.email_exists' using errcode = '23505';
  end if;
  if exists (
    select 1 from private.staff_invites_pending
    where email = v_email and estate_id <> v_estate_id and expires_at > now()
  ) then
    raise exception 'roles.email_exists' using errcode = '23505';
  end if;

  delete from private.staff_invites_pending where expires_at <= now() and (estate_id = v_estate_id or email = v_email);
  insert into private.staff_invites_pending (email, estate_id, inviter_id, full_name, phone, roles)
    values (v_email, v_estate_id, auth.uid(), v_name, p_phone, p_roles)
  on conflict (email) do update set
    expires_at = excluded.expires_at,
    inviter_id = excluded.inviter_id,
    full_name = excluded.full_name,
    phone = excluded.phone,
    roles = excluded.roles
  where staff_invites_pending.estate_id = v_estate_id
    and staff_invites_pending.inviter_id = auth.uid()
    and staff_invites_pending.full_name = v_name
    and staff_invites_pending.phone is not distinct from p_phone
    and staff_invites_pending.roles = p_roles
  returning nonce into v_nonce;
  if v_nonce is null then
    raise exception 'roles.invite_pending' using errcode = '23505';
  end if;
  return v_nonce;
end;
$$;

create function private.attach_staff_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite private.staff_invites_pending%rowtype;
begin
  if new.invited_at is null or new.raw_user_meta_data ->> 'staff_invite_nonce' is null then
    return new;
  end if;

  select * into v_invite from private.staff_invites_pending
    where email = lower(new.email) and nonce::text = new.raw_user_meta_data ->> 'staff_invite_nonce'
      and expires_at > now();
  if not found then
    return new;
  end if;

  perform 1 from public.estates where id = v_invite.estate_id for update;
  delete from private.staff_invites_pending where email = v_invite.email and nonce = v_invite.nonce
    and expires_at > now() returning * into v_invite;
  if not found then
    return new;
  end if;
  if not exists (
    select 1 from public.user_roles
    where estate_id = v_invite.estate_id and user_id = v_invite.inviter_id
      and role = 'super_admin' and revoked_at is null
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  update public.profiles set estate_id = v_invite.estate_id, full_name = v_invite.full_name, phone = v_invite.phone
    where id = new.id and estate_id is null;
  if not found then
    raise exception 'roles.email_exists' using errcode = '23505';
  end if;

  insert into public.user_roles (estate_id, user_id, role, rt_id, granted_by)
    select v_invite.estate_id, new.id, r.role, r.rt_id, v_invite.inviter_id
    from jsonb_to_recordset(v_invite.roles) as r(role public.app_role, rt_id uuid)
    on conflict do nothing;
  return new;
end;
$$;

-- The profile trigger runs first for newly inserted auth accounts.
create trigger staff_invite_attach
  after insert or update of invited_at on auth.users
  for each row execute function private.attach_staff_invite();

create function public.update_estate_contact(p_name text, p_address text, p_city text, p_security_post_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
begin
  if p_name is null or char_length(trim(p_name)) not between 2 and 120
    or (nullif(p_security_post_phone, '') is not null and p_security_post_phone !~ '^\+?[0-9]{3,15}$')
  then
    raise exception 'roles.invalid_estate_contact' using errcode = '22023';
  end if;
  update public.estates set name = trim(p_name), address = nullif(trim(p_address), ''), city = nullif(trim(p_city), '')
    where id = v_estate_id;
  update public.estate_settings set security_post_phone = nullif(p_security_post_phone, '') where estate_id = v_estate_id;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
end;
$$;

alter policy estates_update on public.estates
  using (id = (select private.estate_id()) and (select private.has_role_fresh('super_admin')) and (select private.aal2()));
alter policy estate_settings_update on public.estate_settings
  using (estate_id = (select private.estate_id()) and (select private.has_role_fresh('super_admin')) and (select private.aal2()));

revoke all on function private.lock_role_admin(), private.check_role_scope(uuid, public.app_role, uuid),
  private.notify_role_change(uuid, uuid), private.attach_staff_invite() from public, anon, authenticated;
revoke all on function public.grant_role(uuid, public.app_role, uuid), public.revoke_role(uuid, public.app_role, uuid),
  public.prepare_staff_invite(text, text, text, jsonb), public.update_estate_contact(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.grant_role(uuid, public.app_role, uuid), public.revoke_role(uuid, public.app_role, uuid),
  public.prepare_staff_invite(text, text, text, jsonb), public.update_estate_contact(text, text, text, text)
  to authenticated;
