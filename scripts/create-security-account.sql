-- Creates (or resets the password of) ONE security account in an existing estate. Meant for the TV in the
-- guard post (/tv-satpam), so it does not share a login with a guard on shift.
-- Run in the Supabase SQL Editor of the right project. Safe to run again: it only updates this account.
--
-- Edit the three values below, then run. Choose the password yourself (12+ characters) and keep it
-- in a password manager; it is not stored anywhere else.
do $account$
declare
  v_estate_slug constant text := 'demo-kir2';
  v_email constant text := 'tv@demo-kir2.test';
  v_password constant text := 'GANTI_DENGAN_SANDI_ANDA';
  v_name constant text := 'TV Pos Satpam';

  v_estate uuid;
  v_user uuid;
begin
  if left(v_password, 5) = 'GANTI' then
    raise exception 'Replace the text between the quotes on the v_password line with your own password first.';
  elsif length(v_password) < 12 then
    raise exception 'v_password is % characters; use at least 12.', length(v_password);
  end if;

  select id into v_estate from public.estates where slug = v_estate_slug;
  if v_estate is null then
    raise exception 'No estate with slug %.', v_estate_slug;
  end if;

  select id into v_user from auth.users where lower(email) = lower(v_email);
  if v_user is null then
    v_user := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token,
      created_at, updated_at
    ) values (
      '00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated',
      v_email, extensions.crypt(v_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', v_name),
      '', '', '', '', '', '', '', '', now(), now()
    );
    insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), v_user,
      jsonb_build_object('sub', v_user::text, 'email', v_email),
      'email', v_user::text, now(), now(), now()
    );
  else
    update auth.users
    set encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')), updated_at = now()
    where id = v_user;
  end if;

  update public.profiles
  set estate_id = v_estate, full_name = v_name,
      privacy_consent_version = '2026-12-v1', privacy_consent_at = now()
  where id = v_user;

  if not exists (
    select 1 from public.user_roles
    where estate_id = v_estate and user_id = v_user and role = 'security' and revoked_at is null
  ) then
    insert into public.user_roles (estate_id, user_id, role) values (v_estate, v_user, 'security');
  end if;

  raise notice 'Security account % is ready in estate %.', v_email, v_estate_slug;
end
$account$;
