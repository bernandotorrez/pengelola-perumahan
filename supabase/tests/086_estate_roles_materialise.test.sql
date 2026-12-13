begin;
set search_path = public, extensions;
select plan(51);

-- Assigning a custom role materialises ordinary, tagged user_roles rows, so existing policies and RPCs apply as-is.

create function tests.x(p_sql text) returns void language plpgsql security definer set search_path = ''
  as $$ begin execute p_sql; end $$;
grant execute on function tests.x(text) to authenticated;
create function tests.active_roles(p_user uuid) returns text language sql security definer set search_path = '' as $$
  select coalesce(string_agg(role::text || coalesce('@' || rt_id::text, ''), ',' order by role::text), '')
  from public.user_roles where user_id = p_user and revoked_at is null $$;
create function tests.source_of(p_user uuid, p_role text) returns uuid language sql security definer set search_path = '' as $$
  select source_estate_role_id from public.user_roles where user_id = p_user and role = p_role::public.app_role and revoked_at is null $$;
grant execute on function tests.active_roles(uuid), tests.source_of(uuid, text) to authenticated;

insert into public.estates (id, name, slug, short_code) values
  ('86000000-0000-4000-8000-000000000001', 'Estate 86', 'estate-86', 'E86'),
  ('86000000-0000-4000-8000-000000000002', 'Estate 86 Lain', 'estate-86-lain', 'E86B');
insert into public.rts (id, estate_id, number) values
  ('86000000-0000-4000-8000-000000000011', '86000000-0000-4000-8000-000000000001', 1),
  ('86000000-0000-4000-8000-000000000012', '86000000-0000-4000-8000-000000000001', 2),
  ('86000000-0000-4000-8000-000000000013', '86000000-0000-4000-8000-000000000002', 1);
select set_config('test.admin', tests.create_user('admin86@kir2.test', '86000000-0000-4000-8000-000000000001', array['super_admin']::public.app_role[])::text, true);
select set_config('test.a', tests.create_user('a86@kir2.test', '86000000-0000-4000-8000-000000000001', '{}', null, 'Ani Warga')::text, true);
select set_config('test.b', tests.create_user('b86@kir2.test', '86000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.c', tests.create_user('c86@kir2.test', '86000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.d', tests.create_user('d86@kir2.test', '86000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.e', tests.create_user('e86@kir2.test', '86000000-0000-4000-8000-000000000001', '{}', null, 'Eko Ketua')::text, true);
select set_config('test.gone', tests.create_user('gone86@kir2.test', '86000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.outsider', tests.create_user('outsider86@kir2.test', '86000000-0000-4000-8000-000000000002')::text, true);
select set_config('test.admin2', tests.create_user('admin86b@kir2.test', '86000000-0000-4000-8000-000000000002', array['super_admin']::public.app_role[])::text, true);

-- Roles: WB = [bendahara]; X = [bendahara]; Y = [bendahara, sekretaris]; KR = [ketua_rt, sekretaris]
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select set_config('test.wb', public.create_estate_role('Wakil Bendahara', null, array['bendahara']::public.app_role[])::text, true);
select set_config('test.x', public.create_estate_role('Peran X', null, array['bendahara']::public.app_role[])::text, true);
select set_config('test.y', public.create_estate_role('Peran Y', null, array['bendahara', 'sekretaris']::public.app_role[])::text, true);
select set_config('test.kr', public.create_estate_role('Ketua RT Merangkap', null, array['ketua_rt', 'sekretaris']::public.app_role[])::text, true);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.admin2')::uuid, 'aal2');
select set_config('test.other_role', public.create_estate_role('Peran Lain Estate', null, array['security']::public.app_role[])::text, true);
select tests.clear_auth();

-- Before: user A has no finance rights --------------------------------------------------------------------------
select tests.authenticate_as(current_setting('test.a')::uuid, 'aal2');
select throws_ok($$select public.update_finance_settings('{"ipl_due_day": 11}')$$, '42501', 'finance.insufficient_permission',
  'before assignment the user cannot use a bendahara RPC');
select tests.clear_auth();
select set_config('test.version0', (select claims_version::text from public.profiles where id = current_setting('test.a')::uuid), true);

-- Assign -------------------------------------------------------------------------------------------------------
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok(format($$select public.assign_estate_role(%L, %L)$$, current_setting('test.a'), current_setting('test.wb')), 'assign Wakil Bendahara to A');
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.a')::uuid), 'bendahara', 'exactly the bundle is materialised as active rows');
select is(tests.source_of(current_setting('test.a')::uuid, 'bendahara'), current_setting('test.wb')::uuid, 'the row is tagged with the custom role');
select is((select granted_by from public.user_roles where user_id = current_setting('test.a')::uuid and revoked_at is null), current_setting('test.admin')::uuid,
  'granted_by is the admin who assigned');
select cmp_ok((select claims_version from public.profiles where id = current_setting('test.a')::uuid), '>', current_setting('test.version0')::int,
  'claims_version was bumped so the client refreshes its token');
select ok((select (tests.build_claims(current_setting('test.a')::uuid, 'aal2') -> 'roles') ? 'bendahara'), 'the new JWT carries the base role');
select is((select count(*)::int from public.audit_logs where table_name = 'user_roles' and action = 'insert'
  and (new_data ->> 'user_id') = current_setting('test.a') and (new_data ->> 'source_estate_role_id') = current_setting('test.wb')), 1,
  'the materialised row is audited by the user_roles trigger');

select tests.authenticate_as(current_setting('test.a')::uuid, 'aal2');
select lives_ok($$select public.update_finance_settings('{"ipl_due_day": 11}')$$, 'the holder now passes the real bendahara check');
select throws_ok($$select public.create_estate_role('Eskalasi', null, array['security']::public.app_role[])$$, '42501', 'common.forbidden',
  'a custom role gives no right to manage roles');
select tests.clear_auth();

-- Idempotence
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok(format($$select public.assign_estate_role(%L, %L)$$, current_setting('test.a'), current_setting('test.wb')), 'assigning twice is fine');
select is((select count(*)::int from public.user_roles where user_id = current_setting('test.a')::uuid), 1, 'and creates no duplicate row');
select is((select count(*)::int from public.audit_logs where action = 'rpc:assign_estate_role' and (new_data ->> 'user_id') = current_setting('test.a')), 1,
  'and is audited once');
-- list: holders carry a name, no email
select is((select holder_count from public.list_estate_roles() where id = current_setting('test.wb')::uuid), 1, 'list shows the holder count');
select is((select holders -> 0 ->> 'full_name' from public.list_estate_roles() where id = current_setting('test.wb')::uuid), 'Ani Warga', 'and the holder name');
select is((select (holders -> 0) ? 'email' from public.list_estate_roles() where id = current_setting('test.wb')::uuid), false, 'but never an email');

-- A custom-role row cannot be revoked by hand; the custom role must change ------------------------------------
select throws_ok(format($$select public.revoke_role(%L, 'bendahara')$$, current_setting('test.a')), 'P0001', 'rbac.managed_by_estate_role',
  'revoke_role refuses a row that a custom role manages');

-- Revoke
select lives_ok(format($$select public.revoke_estate_role(%L, %L)$$, current_setting('test.a'), current_setting('test.wb')), 'revoke the custom role');
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.a')::uuid), '', 'its tagged rows are revoked');
select is((select count(*)::int from public.user_roles where user_id = current_setting('test.a')::uuid and revoked_at is not null and revoked_by = current_setting('test.admin')::uuid), 1,
  'the row is revoked (history kept), by the admin');
select tests.authenticate_as(current_setting('test.a')::uuid, 'aal2');
select throws_ok($$select public.update_finance_settings('{"ipl_due_day": 11}')$$, '42501', 'finance.insufficient_permission', 'rights are gone after revoke');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok(format($$select public.revoke_estate_role(%L, %L)$$, current_setting('test.a'), current_setting('test.wb')), 'revoking again is a no-op');
select is((select count(*)::int from public.audit_logs where action = 'rpc:revoke_estate_role' and (old_data ->> 'user_id') = current_setting('test.a')), 1,
  'and is not audited twice');

-- A direct grant of the same role is never duplicated and never revoked by the custom role ---------------------
select public.grant_role(current_setting('test.b')::uuid, 'bendahara');
select public.assign_estate_role(current_setting('test.b')::uuid, current_setting('test.wb')::uuid);
select tests.clear_auth();
select is((select count(*)::int from public.user_roles where user_id = current_setting('test.b')::uuid and role = 'bendahara' and revoked_at is null), 1,
  'a direct role plus the same role through a custom role is one row');
select is(tests.source_of(current_setting('test.b')::uuid, 'bendahara'), null, 'and that row stays a direct grant');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.revoke_estate_role(current_setting('test.b')::uuid, current_setting('test.wb')::uuid);
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.b')::uuid), 'bendahara', 'revoking the custom role keeps the direct grant');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.assign_estate_role(current_setting('test.b')::uuid, current_setting('test.wb')::uuid);
select public.revoke_role(current_setting('test.b')::uuid, 'bendahara');
select tests.clear_auth();
select is(tests.source_of(current_setting('test.b')::uuid, 'bendahara'), current_setting('test.wb')::uuid,
  'revoking the direct grant while the custom role still yields the role leaves the custom-role row');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.revoke_estate_role(current_setting('test.b')::uuid, current_setting('test.wb')::uuid);
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.b')::uuid), '', 'and then nothing is left');

-- A direct grant over a managed row adopts it
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.assign_estate_role(current_setting('test.c')::uuid, current_setting('test.wb')::uuid);
select public.grant_role(current_setting('test.c')::uuid, 'bendahara');
select tests.clear_auth();
select is(tests.source_of(current_setting('test.c')::uuid, 'bendahara'), null, 'grant_role over a managed row turns it into a direct grant');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.revoke_estate_role(current_setting('test.c')::uuid, current_setting('test.wb')::uuid);
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.c')::uuid), 'bendahara', 'the adopted grant survives the custom role');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok(format($$select public.revoke_role(%L, 'bendahara')$$, current_setting('test.c')), 'and can be revoked directly');
select tests.clear_auth();

-- Two custom roles that share a base role do not revoke each other --------------------------------------------
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.assign_estate_role(current_setting('test.d')::uuid, current_setting('test.x')::uuid);
select public.assign_estate_role(current_setting('test.d')::uuid, current_setting('test.y')::uuid);
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.d')::uuid), 'bendahara,sekretaris', 'overlapping bundles give one row per role');
select set_config('test.d_source', tests.source_of(current_setting('test.d')::uuid, 'bendahara')::text, true);
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.revoke_estate_role(current_setting('test.d')::uuid, current_setting('test.d_source')::uuid);
select tests.clear_auth();
select ok(tests.active_roles(current_setting('test.d')::uuid) like '%bendahara%'
  and tests.source_of(current_setting('test.d')::uuid, 'bendahara') <> current_setting('test.d_source')::uuid,
  'revoking the custom role that owned the row re-tags it to the other one instead of revoking');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.revoke_estate_role(current_setting('test.d')::uuid,
  (select id from public.estate_roles where id in (current_setting('test.x')::uuid, current_setting('test.y')::uuid) and id <> current_setting('test.d_source')::uuid));
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.d')::uuid), '', 'revoking the last one clears everything');

-- ketua_rt bundles need an RT and scope only the ketua_rt row ------------------------------------------------
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok(format($$select public.assign_estate_role(%L, %L)$$, current_setting('test.e'), current_setting('test.kr')),
  '22023', 'rbac.rt_required', 'a bundle with ketua_rt needs an RT');
select throws_ok(format($$select public.assign_estate_role(%L, %L, %L)$$, current_setting('test.e'), current_setting('test.kr'), '86000000-0000-4000-8000-000000000013'),
  '22023', 'rbac.invalid_rt', 'the RT must belong to the estate');
select throws_ok(format($$select public.assign_estate_role(%L, %L, %L)$$, current_setting('test.e'), current_setting('test.wb'), '86000000-0000-4000-8000-000000000011'),
  '22023', 'rbac.rt_not_allowed', 'a bundle without ketua_rt refuses an RT');
select is((select count(*)::int from public.user_roles where user_id = current_setting('test.e')::uuid), 0, 'failed assignments leave no rows');
select lives_ok(format($$select public.assign_estate_role(%L, %L, %L)$$, current_setting('test.e'), current_setting('test.kr'), '86000000-0000-4000-8000-000000000011'),
  'assign with a valid RT');
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.e')::uuid), 'ketua_rt@86000000-0000-4000-8000-000000000011,sekretaris',
  'ketua_rt carries the RT and sekretaris stays estate-wide');
select ok((tests.build_claims(current_setting('test.e')::uuid, 'aal2') -> 'rt_scopes') ? '86000000-0000-4000-8000-000000000011', 'the claims carry the RT scope');
select set_config('test.e_sek', (select id::text from public.user_roles where user_id = current_setting('test.e')::uuid and role = 'sekretaris' and revoked_at is null), true);
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select is((select holders -> 0 ->> 'rt_number' from public.list_estate_roles() where id = current_setting('test.kr')::uuid), '1', 'list shows the holder''s RT number');
select lives_ok(format($$select public.assign_estate_role(%L, %L, %L)$$, current_setting('test.e'), current_setting('test.kr'), '86000000-0000-4000-8000-000000000012'),
  're-assigning with another RT moves the scope');
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.e')::uuid), 'ketua_rt@86000000-0000-4000-8000-000000000012,sekretaris', 'the ketua_rt row now points at RT 2');
select is((select id::text from public.user_roles where user_id = current_setting('test.e')::uuid and role = 'sekretaris' and revoked_at is null), current_setting('test.e_sek'),
  'the sekretaris row was not touched');

-- Isolation and eligibility ------------------------------------------------------------------------------------
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok(format($$select public.assign_estate_role(%L, %L)$$, current_setting('test.outsider'), current_setting('test.wb')),
  'P0001', 'rbac.user_not_found', 'a user of another estate cannot be assigned');
select throws_ok(format($$select public.assign_estate_role(%L, %L)$$, current_setting('test.a'), current_setting('test.other_role')),
  'P0001', 'common.not_found', 'another estate''s custom role cannot be used');
select tests.clear_auth();
select tests.x(format($$update public.profiles set anonymized_at = now() where id = %L$$, current_setting('test.gone')));
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok(format($$select public.assign_estate_role(%L, %L)$$, current_setting('test.gone'), current_setting('test.wb')),
  'P0001', 'rbac.user_not_found', 'an anonymised account cannot be assigned');
-- last super_admin protection is untouched
select throws_ok(format($$select public.revoke_role(%L, 'super_admin')$$, current_setting('test.admin')), 'P0001', 'roles.last_super_admin',
  'the last super_admin still cannot be revoked');
select tests.clear_auth();
select throws_ok(format($$insert into public.user_roles (estate_id, user_id, role, source_estate_role_id) values ('86000000-0000-4000-8000-000000000001', %L, 'security', %L)$$,
  current_setting('test.a'), current_setting('test.other_role')), '23503', null, 'a row cannot be tagged with another estate''s custom role');
select is((select count(*)::int from public.user_roles where role = 'super_admin' and source_estate_role_id is not null), 0,
  'no super_admin row is ever managed by a custom role');

select * from finish();
rollback;
