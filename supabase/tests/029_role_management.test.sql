begin;
select extensions.plan(10);

insert into public.estates (id, name, slug, short_code) values
  ('ad000000-0000-4000-8000-000000000001', 'Role Test', 'role-test', 'ROLES'),
  ('ad000000-0000-4000-8000-000000000002', 'Other Estate', 'role-test-other', 'OTHER');
insert into public.rts (id, estate_id, number) values
  ('ad000000-0000-4000-8000-000000000003', 'ad000000-0000-4000-8000-000000000001', 1),
  ('ad000000-0000-4000-8000-000000000004', 'ad000000-0000-4000-8000-000000000002', 1);

select set_config('test.role_admin', tests.create_user(
  'role-admin@kir2.test', 'ad000000-0000-4000-8000-000000000001', array['super_admin']::public.app_role[]
)::text, true);
select set_config('test.role_member', tests.create_user(
  'role-member@kir2.test', 'ad000000-0000-4000-8000-000000000001'
)::text, true);
select set_config('test.role_outsider', tests.create_user(
  'role-outsider@kir2.test', 'ad000000-0000-4000-8000-000000000002'
)::text, true);

select tests.authenticate_as(current_setting('test.role_admin')::uuid, 'aal1');
select extensions.throws_ok(
  format('select public.grant_role(%L, %L)', current_setting('test.role_member'), 'bendahara'),
  '42501', 'common.forbidden', 'MFA is required to grant a role'
);
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.role_admin')::uuid, 'aal2');
select extensions.throws_ok(
  format('select public.grant_role(%L, %L)', current_setting('test.role_outsider'), 'bendahara'),
  '42501', 'common.forbidden', 'Cross-estate grants are rejected'
);
select extensions.throws_ok(
  format('select public.grant_role(%L, %L, %L)', current_setting('test.role_member'), 'ketua_rt', 'ad000000-0000-4000-8000-000000000004'),
  '22023', 'roles.invalid_scope', 'An RT scope must belong to the estate'
);
select extensions.throws_ok(
  format('select public.grant_role(%L, %L)', current_setting('test.role_member'), 'warga'),
  '22P02', 'invalid input value for enum app_role: "warga"', 'Warga cannot be granted manually'
);
select extensions.throws_ok(
  format('select public.revoke_role(%L, %L)', current_setting('test.role_admin'), 'super_admin'),
  'P0001', 'roles.last_super_admin', 'Last super admin cannot be revoked'
);
select extensions.lives_ok(
  format('select public.grant_role(%L, %L, %L)', current_setting('test.role_member'), 'ketua_rt', 'ad000000-0000-4000-8000-000000000003'),
  'Grant a valid scoped role'
);
select extensions.lives_ok(
  format('select public.revoke_role(%L, %L, %L)', current_setting('test.role_member'), 'ketua_rt', 'ad000000-0000-4000-8000-000000000003'),
  'Revoke a valid scoped role'
);
select extensions.throws_ok(
  $$select public.prepare_staff_invite('role-outsider@kir2.test', 'Other User', null, '[{"role":"security"}]')$$,
  '23505', 'roles.email_exists', 'Reject invitations for accounts already in another estate'
);
select set_config('test.invite_nonce', public.prepare_staff_invite(
  'role-invite@kir2.test', 'Role Invite', '6281200000099', '[{"role":"security"}]'
)::text, true);
select tests.clear_auth();

select set_config('test.invitee', tests.create_user('role-invite@kir2.test')::text, true);
update auth.users
set invited_at = now(), raw_user_meta_data = jsonb_build_object('staff_invite_nonce', current_setting('test.invite_nonce'))
where id = current_setting('test.invitee')::uuid;
select extensions.is(
  (select estate_id from public.profiles where id = current_setting('test.invitee')::uuid),
  'ad000000-0000-4000-8000-000000000001'::uuid, 'Staff invite attaches the estate'
);
select extensions.is(
  (select role from public.user_roles where user_id = current_setting('test.invitee')::uuid),
  'security'::public.app_role, 'Staff invite grants the selected role'
);
select * from extensions.finish();
rollback;
