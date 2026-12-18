begin;
set search_path = public, extensions;
select plan(7);
select id as unit from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12' \gset
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select public.create_visitor_pass(:'unit','Guest','guest',now(),now()+interval '1 day') as result \gset
select (:'result'::jsonb->>'pass_id') as pass \gset
select is(public.get_my_visitor_code(:'pass'), :'result'::jsonb->>'token','the host gets the original code');
select tests.authenticate_as('11111111-1111-1111-1111-111111111109','aal2');
select throws_ok(format('select public.get_my_visitor_code(%L,true)', :'pass'),'42501',null,'guards cannot retrieve or replace codes');
select tests.clear_auth();
update public.visitor_passes set token_hash = encode(extensions.digest('legacy','sha256'),'hex') where id = :'pass';
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select is(public.get_my_visitor_code(:'pass'),null::text,'legacy code needs confirmation');
select is((select token_hash from public.visitor_passes where id = :'pass'),encode(extensions.digest('legacy','sha256'),'hex'),'read preserves old links');
select public.get_my_visitor_code(:'pass',true) as replacement \gset
select is(public.get_my_visitor_code(:'pass',true),:'replacement','replacement is idempotent');
select is((select token_hash from public.visitor_passes where id = :'pass'),encode(extensions.digest(:'replacement','sha256'),'hex'),'replacement matches the gate hash');
select public.cancel_visitor_pass(:'pass');
select throws_ok(format('select public.get_my_visitor_code(%L)', :'pass'),'42501',null,'cancelled code is unavailable');
select * from finish();
rollback;
