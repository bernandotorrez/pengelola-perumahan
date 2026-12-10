-- pgTAP test helpers (committed in tests schema for subsequent *.test.sql files)
create schema if not exists tests;
grant usage on schema tests to authenticated;

create or replace function tests.create_user(
  p_email text,
  p_estate uuid default null,
  p_roles public.app_role[] default '{}',
  p_rt uuid default null,
  p_full_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := gen_random_uuid();
  v_name text := coalesce(p_full_name, split_part(p_email, '@', 1));
  v_role public.app_role;
begin
  if char_length(v_name) < 2 then
    v_name := 'User Test';
  end if;

  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    email_change_token_current,
    phone_change,
    phone_change_token,
    reauthentication_token,
    created_at,
    updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    p_email,
    extensions.crypt('Password123!', extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', v_name),
    '', '', '', '', '', '', '', '',
    now(),
    now()
  );

  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(),
    v_user_id,
    jsonb_build_object('sub', v_user_id::text, 'email', p_email),
    'email',
    v_user_id::text,
    now(),
    now(),
    now()
  );

  if p_estate is not null then
    update public.profiles
    set estate_id = p_estate, full_name = v_name
    where id = v_user_id;

    foreach v_role in array coalesce(p_roles, '{}') loop
      insert into public.user_roles (estate_id, user_id, role, rt_id)
      values (
        p_estate,
        v_user_id,
        v_role,
        case when v_role = 'ketua_rt' then p_rt else null end
      );
    end loop;
  end if;

  return v_user_id;
end;
$$;

create or replace function tests.make_resident(
  p_user uuid,
  p_unit uuid,
  p_status public.household_status default 'verified',
  p_head boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid;
  v_rt_id uuid;
  v_hh_id uuid := gen_random_uuid();
  v_res_id uuid := gen_random_uuid();
  v_name text;
begin
  select u.estate_id, u.rt_id into v_estate_id, v_rt_id
  from public.units u
  where u.id = p_unit;

  select full_name into v_name
  from public.profiles
  where id = p_user;

  update public.profiles set estate_id = v_estate_id where id = p_user and estate_id is null;

  insert into public.households (
    id, estate_id, unit_id, rt_id, status, occupancy, move_in_date, submitted_by, verified_at
  ) values (
    v_hh_id,
    v_estate_id,
    p_unit,
    v_rt_id,
    p_status,
    'owner',
    current_date - 30,
    p_user,
    case when p_status = 'verified' then now() else null end
  );

  insert into public.residents (
    id, estate_id, household_id, unit_id, rt_id, user_id, full_name, relationship, is_active
  ) values (
    v_res_id,
    v_estate_id,
    v_hh_id,
    p_unit,
    v_rt_id,
    p_user,
    coalesce(v_name, 'Warga Uji'),
    case when p_head then 'head'::public.relationship else 'child'::public.relationship end,
    true
  );

  if p_head then
    update public.households set head_resident_id = v_res_id where id = v_hh_id;
  end if;

  return v_hh_id;
end;
$$;

create or replace function tests.build_claims(p_user uuid, p_aal text default 'aal1')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event jsonb;
  v_result jsonb;
begin
  v_event := jsonb_build_object(
    'user_id', p_user::text,
    'claims', jsonb_build_object(
      'sub', p_user::text,
      'role', 'authenticated',
      'aal', p_aal
    )
  );
  v_result := private.custom_access_token_hook(v_event);
  return v_result -> 'claims';
end;
$$;

create or replace function tests.authenticate_as(p_user uuid, p_aal text default 'aal1')
returns void
language plpgsql
as $$
declare
  v_claims jsonb;
begin
  v_claims := tests.build_claims(p_user, p_aal);
  perform set_config('request.jwt.claims', v_claims::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  execute 'set local role authenticated';
end;
$$;

create or replace function tests.clear_auth()
returns void
language plpgsql
as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

grant execute on function tests.authenticate_as(uuid, text) to authenticated;
grant execute on function tests.clear_auth() to authenticated;

select extensions.plan(1);
select extensions.pass('test helpers ready');
select * from extensions.finish();
