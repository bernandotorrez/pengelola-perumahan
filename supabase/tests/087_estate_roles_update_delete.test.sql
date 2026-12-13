begin;
set search_path = public, extensions;
select plan(37);

-- Editing a custom role re-syncs every holder; deleting one revokes what it materialised and nothing else.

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
  ('87000000-0000-4000-8000-000000000001', 'Estate 87', 'estate-87', 'E87'),
  ('87000000-0000-4000-8000-000000000002', 'Estate 87 Lain', 'estate-87-lain', 'E87B');
insert into public.rts (id, estate_id, number) values
  ('87000000-0000-4000-8000-000000000011', '87000000-0000-4000-8000-000000000001', 1);
select set_config('test.admin', tests.create_user('admin87@kir2.test', '87000000-0000-4000-8000-000000000001', array['super_admin']::public.app_role[])::text, true);
select set_config('test.admin2', tests.create_user('admin87b@kir2.test', '87000000-0000-4000-8000-000000000002', array['super_admin']::public.app_role[])::text, true);
select set_config('test.u1', tests.create_user('u1-87@kir2.test', '87000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.u2', tests.create_user('u2-87@kir2.test', '87000000-0000-4000-8000-000000000001', array['bendahara']::public.app_role[])::text, true);
select set_config('test.u3', tests.create_user('u3-87@kir2.test', '87000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.u4', tests.create_user('u4-87@kir2.test', '87000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.u5', tests.create_user('u5-87@kir2.test', '87000000-0000-4000-8000-000000000001', array['bendahara']::public.app_role[])::text, true);
select set_config('test.gone', tests.create_user('gone87@kir2.test', '87000000-0000-4000-8000-000000000001')::text, true);

select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select set_config('test.r', public.create_estate_role('Peran R', null, array['bendahara']::public.app_role[])::text, true);
select public.assign_estate_role(current_setting('test.u1')::uuid, current_setting('test.r')::uuid);
select public.assign_estate_role(current_setting('test.u2')::uuid, current_setting('test.r')::uuid);
select public.assign_estate_role(current_setting('test.gone')::uuid, current_setting('test.r')::uuid);
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.u1')::uuid) || '|' || tests.active_roles(current_setting('test.u2')::uuid), 'bendahara|bendahara',
  'setup: both holders have bendahara (U2 directly)');
select set_config('test.u1_row', (select id::text from public.user_roles where user_id = current_setting('test.u1')::uuid and revoked_at is null), true);
select set_config('test.version0', (select claims_version::text from public.profiles where id = current_setting('test.u1')::uuid), true);

-- Name-only edit does not touch rows
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.update_estate_role(current_setting('test.r')::uuid, 'Peran R Baru', 'Catatan', array['bendahara']::public.app_role[]);
select tests.clear_auth();
select is((select id::text from public.user_roles where user_id = current_setting('test.u1')::uuid and revoked_at is null), current_setting('test.u1_row'),
  'a rename keeps the materialised rows as they are');

-- Swap the bundle: bendahara -> sekretaris
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok(format($$select public.update_estate_role(%L, 'Peran R Baru', null, array['sekretaris']::public.app_role[])$$, current_setting('test.r')), 'change the bundle');
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.u1')::uuid), 'sekretaris', 'a holder swaps bendahara for sekretaris');
select is(tests.active_roles(current_setting('test.u2')::uuid), 'bendahara,sekretaris', 'a holder with a direct bendahara keeps it and gains sekretaris');
select is(tests.source_of(current_setting('test.u2')::uuid, 'bendahara'), null, 'the direct row was not touched');
select cmp_ok((select claims_version from public.profiles where id = current_setting('test.u1')::uuid), '>', current_setting('test.version0')::int,
  'holders get their claims bumped');
select ok(exists (select 1 from public.notifications where user_id = current_setting('test.u1')::uuid and title = 'Peran Anda berubah'), 'and are notified');
select tests.authenticate_as(current_setting('test.u1')::uuid, 'aal2');
select throws_ok($$select public.update_finance_settings('{"ipl_due_day": 11}')$$, '42501', 'finance.insufficient_permission', 'the removed base role no longer passes real checks');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.u2')::uuid, 'aal2');
select lives_ok($$select public.update_finance_settings('{"ipl_due_day": 11}')$$, 'and the direct one still does');
select tests.clear_auth();

-- Grow, then shrink
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.update_estate_role(current_setting('test.r')::uuid, 'Peran R Baru', null, array['sekretaris', 'security']::public.app_role[]);
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.u1')::uuid), 'security,sekretaris', 'adding a base role reaches all holders');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.update_estate_role(current_setting('test.r')::uuid, 'Peran R Baru', null, array['sekretaris']::public.app_role[]);
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.u1')::uuid), 'sekretaris', 'removing a base role revokes only that tagged row');
select is((select count(*)::int from public.user_roles where user_id = current_setting('test.gone')::uuid and revoked_at is null), 1,
  'setup: the soon-anonymised holder has one active row');

-- An anonymised holder is not resurrected by a later edit
select tests.x(format($$update public.user_roles set revoked_at = now() where user_id = %L$$, current_setting('test.gone')));
select tests.x(format($$update public.profiles set anonymized_at = now() where id = %L$$, current_setting('test.gone')));
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select is((select holder_count from public.list_estate_roles() where id = current_setting('test.r')::uuid), 2, 'list does not count the anonymised holder');
select public.update_estate_role(current_setting('test.r')::uuid, 'Peran R Baru', null, array['sekretaris', 'security']::public.app_role[]);
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.gone')::uuid), '', 'the anonymised account gets no roles back');
select is((select count(*)::int from public.estate_role_assignments where user_id = current_setting('test.gone')::uuid), 0, 'and its stale assignment is cleaned up');

-- ketua_rt in a bundle -----------------------------------------------------------------------------------------
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok(format($$select public.update_estate_role(%L, 'Peran R Baru', null, array['ketua_rt', 'sekretaris']::public.app_role[])$$, current_setting('test.r')),
  'P0001', 'rbac.rt_required_for_holders', 'adding ketua_rt is refused while holders have no RT');
select is((select base_roles from public.list_estate_roles() where id = current_setting('test.r')::uuid), array['sekretaris', 'security']::public.app_role[],
  'and nothing changed');
select set_config('test.kr', public.create_estate_role('Ketua RT Plus', null, array['ketua_rt', 'security']::public.app_role[])::text, true);
select public.assign_estate_role(current_setting('test.u3')::uuid, current_setting('test.kr')::uuid, '87000000-0000-4000-8000-000000000011');
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.u3')::uuid), 'ketua_rt@87000000-0000-4000-8000-000000000011,security', 'setup: ketua_rt holder with an RT');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select public.update_estate_role(current_setting('test.kr')::uuid, 'Ketua RT Plus', null, array['security']::public.app_role[]);
select tests.clear_auth();
select is(tests.active_roles(current_setting('test.u3')::uuid), 'security', 'dropping ketua_rt revokes the scoped row');
select is((select rt_id from public.estate_role_assignments where user_id = current_setting('test.u3')::uuid and estate_role_id = current_setting('test.kr')::uuid), null,
  'and clears the assignment''s RT');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok(format($$select public.update_estate_role(%L, 'Ketua RT Plus', null, array['ketua_rt', 'security']::public.app_role[])$$, current_setting('test.kr')),
  'P0001', 'rbac.rt_required_for_holders', 'adding ketua_rt back needs the holder to be re-assigned with an RT first');
select tests.clear_auth();

-- Delete -----------------------------------------------------------------------------------------------------
-- R2 = [bendahara] held by U4 (also holds R3) and by U5 (who has a direct bendahara); U3 holds only R2
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select set_config('test.r2', public.create_estate_role('Peran R2', null, array['bendahara']::public.app_role[])::text, true);
select set_config('test.r3', public.create_estate_role('Peran R3', null, array['bendahara', 'sekretaris']::public.app_role[])::text, true);
select public.assign_estate_role(current_setting('test.u1')::uuid, current_setting('test.r2')::uuid);
select public.assign_estate_role(current_setting('test.u4')::uuid, current_setting('test.r2')::uuid);
select public.assign_estate_role(current_setting('test.u4')::uuid, current_setting('test.r3')::uuid);
select public.assign_estate_role(current_setting('test.u5')::uuid, current_setting('test.r2')::uuid);
select tests.clear_auth();
select tests.x(format($$update public.estate_roles set name = name where id = %L$$, current_setting('test.r2')));
select set_config('test.u4_source', tests.source_of(current_setting('test.u4')::uuid, 'bendahara')::text, true);

select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok(format($$select public.delete_estate_role(%L)$$, current_setting('test.r2')), 'delete a custom role that has holders');
select tests.clear_auth();
select is((select count(*)::int from public.estate_roles where id = current_setting('test.r2')::uuid), 0, 'the role is gone');
select is((select count(*)::int from public.estate_role_assignments where estate_role_id = current_setting('test.r2')::uuid), 0, 'and its assignments');
select is(tests.active_roles(current_setting('test.u1')::uuid), 'security,sekretaris', 'a holder keeps what other custom roles give and loses the deleted role''s bendahara');
select is(tests.active_roles(current_setting('test.u5')::uuid), 'bendahara', 'a direct grant survives the delete');
select is(tests.active_roles(current_setting('test.u4')::uuid), 'bendahara,sekretaris', 'overlap: the other custom role keeps the shared base role');
select is(tests.source_of(current_setting('test.u4')::uuid, 'bendahara'), current_setting('test.r3')::uuid, 'and the row is re-tagged to it');
select is((select count(*)::int from public.user_roles where source_estate_role_id = current_setting('test.r2')::uuid), 0, 'no row, revoked or not, still points at the deleted role');
select is((select count(*)::int from public.user_roles where user_id = current_setting('test.u1')::uuid and role = 'bendahara' and revoked_at is not null), 2,
  'the revoked bendahara rows (bundle swap, then delete) stay as history');
select is((select count(*)::int from public.audit_logs where action = 'rpc:delete_estate_role' and record_id = current_setting('test.r2')::uuid
  and (old_data ->> 'name') = 'Peran R2' and (new_data ->> 'holders')::int = 3), 1, 'the delete is audited with the old definition and holder count');

-- Another estate cannot touch these roles
select tests.authenticate_as(current_setting('test.admin2')::uuid, 'aal2');
select throws_ok(format($$select public.delete_estate_role(%L)$$, current_setting('test.r3')), 'P0001', 'common.not_found', 'another estate cannot delete the role');
select throws_ok(format($$select public.update_estate_role(%L, 'Curi', null, array['security']::public.app_role[])$$, current_setting('test.r3')), 'P0001', 'common.not_found',
  'nor update it');
select is((select count(*)::int from public.list_estate_roles()), 0, 'nor list it');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok(format($$delete from public.estate_roles where id = %L$$, current_setting('test.r3')), '42501', null, 'a direct DELETE is not granted');
select tests.clear_auth();
select is((select count(*)::int from public.estate_roles where id = current_setting('test.r3')::uuid), 1, 'and the role is still there');

select * from finish();
rollback;
