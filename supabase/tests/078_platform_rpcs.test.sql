begin;
set search_path = public, extensions;
select plan(62);

-- Reads that must bypass RLS (the caller under test is a platform admin who sees no estate rows by design).
create function tests.estate_id(p_slug text) returns uuid language sql security definer set search_path = ''
  as $$ select id from public.estates where slug = p_slug $$;
create function tests.q(p_sql text) returns text language plpgsql security definer set search_path = ''
  as $$ declare r text; begin execute p_sql into r; return r; end $$;
grant execute on function tests.estate_id(text), tests.q(text) to authenticated;

-- Fixtures: one populated estate, a platform admin, an estate super_admin, a candidate first admin -------------
insert into public.estates (id, name, slug, short_code, city) values
  ('78000000-0000-4000-8000-000000000001', 'Estate Terisi', 'terisi-78', 'TRS78', 'Depok');
insert into public.rts (id, estate_id, number) values ('78000000-0000-4000-8000-000000000011', '78000000-0000-4000-8000-000000000001', 1);
insert into public.blocks (id, estate_id, rt_id, code) values
  ('78000000-0000-4000-8000-000000000021', '78000000-0000-4000-8000-000000000001', '78000000-0000-4000-8000-000000000011', 'A');
insert into public.units (id, estate_id, block_id, rt_id, number, label) values
  ('78000000-0000-4000-8000-000000000031', '78000000-0000-4000-8000-000000000001', '78000000-0000-4000-8000-000000000021', '78000000-0000-4000-8000-000000000011', '1', 'A-1'),
  ('78000000-0000-4000-8000-000000000032', '78000000-0000-4000-8000-000000000001', '78000000-0000-4000-8000-000000000021', '78000000-0000-4000-8000-000000000011', '2', 'A-2');
select set_config('test.platform', tests.create_user('platform78@satupagar.test')::text, true);
insert into public.platform_admins (user_id) values (current_setting('test.platform')::uuid);
select set_config('test.estate_admin', tests.create_user('estate-admin78@kir2.test', '78000000-0000-4000-8000-000000000001',
  array['super_admin']::public.app_role[])::text, true);
select tests.make_resident(tests.create_user('warga78@kir2.test', '78000000-0000-4000-8000-000000000001'),
  '78000000-0000-4000-8000-000000000031', 'verified', true);
select set_config('test.candidate', tests.create_user('candidate78@kir2.test')::text, true);
select set_config('test.candidate2', tests.create_user('candidate78b@kir2.test')::text, true);

-- Access control: every platform RPC, every kind of caller ----------------------------------------------------
set local role anon;
select throws_ok($$select * from public.platform_list_estates()$$, '42501', null, 'anon: platform_list_estates');
select throws_ok($$select public.platform_create_estate('anon-78', 'Anon')$$, '42501', null, 'anon: platform_create_estate');
select throws_ok($$select public.platform_set_estate_active('78000000-0000-4000-8000-000000000001', false)$$, '42501', null,
  'anon: platform_set_estate_active');
select throws_ok($$select public.platform_grant_first_admin('78000000-0000-4000-8000-000000000001', gen_random_uuid())$$, '42501', null,
  'anon: platform_grant_first_admin');
reset role;

select tests.authenticate_as(current_setting('test.estate_admin')::uuid, 'aal2');
select throws_ok($$select * from public.platform_list_estates()$$, '42501', 'common.forbidden',
  'estate super_admin (aal2): platform_list_estates');
select throws_ok($$select public.platform_create_estate('nope-78', 'Nope')$$, '42501', 'common.forbidden',
  'estate super_admin (aal2): platform_create_estate');
select throws_ok($$select public.platform_set_estate_active('78000000-0000-4000-8000-000000000001', false)$$, '42501',
  'common.forbidden', 'estate super_admin (aal2): platform_set_estate_active');
select throws_ok(format($$select public.platform_grant_first_admin('78000000-0000-4000-8000-000000000001', %L)$$,
  current_setting('test.candidate')), '42501', 'common.forbidden', 'estate super_admin (aal2): platform_grant_first_admin');
select throws_ok($$select public.platform_find_user_by_email('candidate78@kir2.test')$$, '42501', null,
  'estate super_admin: platform_find_user_by_email (service role only)');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal1');
select throws_ok($$select * from public.platform_list_estates()$$, '42501', 'auth.mfa_required',
  'platform admin without aal2: platform_list_estates');
select throws_ok($$select public.platform_create_estate('nomfa-78', 'No MFA')$$, '42501', 'auth.mfa_required',
  'platform admin without aal2: platform_create_estate');
select throws_ok($$select public.platform_set_estate_active('78000000-0000-4000-8000-000000000001', false)$$, '42501',
  'auth.mfa_required', 'platform admin without aal2: platform_set_estate_active');
select throws_ok(format($$select public.platform_grant_first_admin('78000000-0000-4000-8000-000000000001', %L)$$,
  current_setting('test.candidate')), '42501', 'auth.mfa_required', 'platform admin without aal2: platform_grant_first_admin');
select tests.clear_auth();
select is((select count(*)::int from public.estates where slug in ('nomfa-78', 'nope-78', 'anon-78')), 0, 'no estate was created by a refused call');

-- platform_list_estates: aggregate counts only ---------------------------------------------------------------------------
select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal2');
select is(
  (select array_agg(a order by a) from unnest((select proargnames from pg_proc where oid = 'public.platform_list_estates()'::regprocedure)) a
    where a is not null),
  array['active_households_count', 'city', 'created_at', 'id', 'is_active', 'max_homes', 'name', 'slug', 'timezone', 'units_count'],
  'platform_list_estates returns identity columns, counts and the plan limit only'
);
select is((select units_count from public.platform_list_estates() where slug = 'terisi-78'), 2::bigint, 'units are counted');
select is((select active_households_count from public.platform_list_estates() where slug = 'terisi-78'), 1::bigint,
  'verified households are counted');
select ok((select count(*) from public.platform_list_estates()) >= 2, 'all estates are listed (seeded KIR 2 and the fixture)');

-- platform_create_estate -----------------------------------------------------------------------------------------------
select is((public.platform_create_estate('bumi-asri', 'Perumahan Bumi Asri', 'Bogor') ->> 'slug'), 'bumi-asri',
  'create returns the new estate');
select is(tests.q($$select short_code from public.estates where slug = 'bumi-asri'$$), 'BUMIASRI', 'short_code is derived from the slug');
select is(tests.q($$select timezone from public.estates where slug = 'bumi-asri'$$), 'Asia/Jakarta', 'timezone defaults to Asia/Jakarta');
select is(tests.q($$select is_active::text from public.estates where slug = 'bumi-asri'$$), 'true', 'a new estate is active');
select is(tests.q($$select count(*) from public.estate_settings s join public.estates e on e.id = s.estate_id where e.slug = 'bumi-asri'$$), '1',
  'settings are seeded');
select is(tests.q($$select count(*) from public.cash_categories c join public.estates e on e.id = c.estate_id where e.slug = 'bumi-asri'$$), '18',
  '17 system cash categories are seeded');
select is(tests.q($$select count(*) from public.document_folders f join public.estates e on e.id = f.estate_id where e.slug = 'bumi-asri'$$), '8',
  '8 default document folders are seeded');
select is(tests.q($$select count(*) from public.security_posts p join public.estates e on e.id = p.estate_id where e.slug = 'bumi-asri'$$), '1',
  'the security post is seeded by the estate trigger');
select is((public.platform_create_estate('bumiasri', 'Bumi Asri Dua', null, 'Asia/Makassar') ->> 'slug'), 'bumiasri', 'a second, similar slug is accepted');
select is(tests.q($$select short_code from public.estates where slug = 'bumiasri'$$),
  'BUMIASR2', 'a colliding short_code gets a number suffix');
select is(tests.q($$select timezone from public.estates where slug = 'bumiasri'$$), 'Asia/Makassar', 'a custom timezone is stored');
select throws_ok($$select public.platform_create_estate('bumi-asri', 'Duplikat')$$, '23505', 'platform.slug_taken', 'duplicate slug fails');
select throws_ok($$select public.platform_create_estate('www', 'Reserved')$$, '22023', 'platform.slug_reserved', 'reserved slug (www) fails');
select throws_ok($$select public.platform_create_estate('platform', 'Reserved')$$, '22023', 'platform.slug_reserved', 'reserved slug (platform) fails');
select throws_ok($$select public.platform_create_estate('supabase', 'Reserved')$$, '22023', 'platform.slug_reserved', 'reserved slug (supabase) fails');
select throws_ok($$select public.platform_create_estate('Bad_Slug', 'Bad')$$, '22023', 'platform.invalid_slug', 'uppercase/underscore slug fails');
select throws_ok($$select public.platform_create_estate('a', 'Bad')$$, '22023', 'platform.invalid_slug', 'one-character slug fails');
select throws_ok($$select public.platform_create_estate('-ab', 'Bad')$$, '22023', 'platform.invalid_slug', 'leading hyphen fails');
select throws_ok($$select public.platform_create_estate('ab-', 'Bad')$$, '22023', 'platform.invalid_slug', 'trailing hyphen fails');
select throws_ok($$select public.platform_create_estate('ab--cd', 'Bad')$$, '22023', 'platform.invalid_slug', 'double hyphen fails');
select throws_ok($$select public.platform_create_estate('ok-slug', 'X')$$, '22023', 'platform.invalid_estate', 'a one-character name fails');
select throws_ok($$select public.platform_create_estate('ok-slug', 'Nama Baik', null, 'Mars/Olympus')$$, '22023', 'platform.invalid_estate',
  'an unknown timezone fails');

-- platform_set_estate_active ------------------------------------------------------------------------------------------
select is((public.platform_set_estate_active('78000000-0000-4000-8000-000000000001', false) ->> 'is_active')::boolean, false,
  'deactivate returns the new state');
select is(tests.q($$select (deactivated_at is not null and not is_active)::text from public.estates where id = '78000000-0000-4000-8000-000000000001'$$), 'true',
  'the estate is inactive with a deactivation time');
select tests.clear_auth();
select is(tests.build_claims(current_setting('test.estate_admin')::uuid) -> 'estate_id', 'null'::jsonb,
  'users of the deactivated estate lose their estate claim');
select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal2');
select is((public.platform_set_estate_active('78000000-0000-4000-8000-000000000001', true) ->> 'is_active')::boolean, true,
  'reactivate returns the new state');
select throws_ok($$select public.platform_set_estate_active(gen_random_uuid(), true)$$, 'P0001', 'common.not_found', 'unknown estate');

-- platform_grant_first_admin ------------------------------------------------------------------------------------------
select is((public.platform_grant_first_admin(
  tests.estate_id('bumi-asri'), current_setting('test.candidate')::uuid) ->> 'granted')::boolean, true,
  'the first admin is appointed');
select tests.clear_auth();
select ok(exists (select 1 from public.user_roles ur join public.estates e on e.id = ur.estate_id
  where e.slug = 'bumi-asri' and ur.user_id = current_setting('test.candidate')::uuid and ur.role = 'super_admin' and ur.revoked_at is null),
  'the super_admin role exists');
select is((select e.slug from public.profiles p join public.estates e on e.id = p.estate_id where p.id = current_setting('test.candidate')::uuid),
  'bumi-asri', 'the profile is linked to the estate');
select ok((tests.build_claims(current_setting('test.candidate')::uuid) -> 'roles') ? 'super_admin',
  'the new admin receives the super_admin claim');
select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal2');
select is((public.platform_grant_first_admin(
  tests.estate_id('bumi-asri'), current_setting('test.candidate')::uuid) ->> 'granted')::boolean, false,
  'appointing the same admin again is a no-op');
select throws_ok(format($$select public.platform_grant_first_admin(%L, %L)$$,
  tests.estate_id('bumi-asri'), current_setting('test.candidate2')), '23505', 'platform.estate_has_admin',
  'a second first-admin is refused');
select throws_ok(format($$select public.platform_grant_first_admin(%L, %L)$$,
  tests.estate_id('bumiasri'), current_setting('test.estate_admin')), '23505', 'platform.user_in_other_estate',
  'an account of another estate cannot be appointed');
select throws_ok(format($$select public.platform_grant_first_admin(%L, %L)$$,
  tests.estate_id('bumiasri'), current_setting('test.platform')), 'P0001',
  'platform.admin_cannot_be_estate_admin', 'a platform admin cannot be appointed to an estate');
select throws_ok($$select public.platform_grant_first_admin(tests.estate_id('bumiasri'), gen_random_uuid())$$,
  'P0001', 'common.not_found', 'an unknown user is refused');
select throws_ok(format($$select public.platform_grant_first_admin(gen_random_uuid(), %L)$$, current_setting('test.candidate2')),
  'P0001', 'common.not_found', 'an unknown estate is refused');
select tests.clear_auth();

-- Audit ------------------------------------------------------------------------------------------------------------------
select ok((select count(*) >= 1 from public.audit_logs where action = 'rpc:platform_list_estates' and actor_id = current_setting('test.platform')::uuid),
  'listing is audited');
select is((select count(*)::int from public.audit_logs where action = 'rpc:platform_create_estate' and actor_id = current_setting('test.platform')::uuid),
  2, 'both creations are audited with the actor');
select is((select count(*)::int from public.audit_logs where action = 'rpc:platform_set_estate_active' and actor_id = current_setting('test.platform')::uuid),
  2, 'both activation changes are audited');
select is((select new_data ->> 'user_id' from public.audit_logs where action = 'rpc:platform_grant_first_admin'
  and actor_id = current_setting('test.platform')::uuid and (new_data ->> 'user_id') is not null order by id limit 1),
  current_setting('test.candidate'), 'the appointment is audited with the appointed user');
select is((select count(*)::int from public.audit_logs where action like 'rpc:platform_%' and (new_data::text like '%@%')), 0,
  'audit rows carry no email addresses');

-- Service role helper ---------------------------------------------------------------------------------------------------
set local role service_role;
select is(public.platform_find_user_by_email(' Candidate78@kir2.test '), current_setting('test.candidate')::uuid,
  'service role can resolve an account by email');
select is(public.platform_find_user_by_email('nobody78@kir2.test'), null, 'unknown email returns null');
reset role;

select * from finish();
rollback;
