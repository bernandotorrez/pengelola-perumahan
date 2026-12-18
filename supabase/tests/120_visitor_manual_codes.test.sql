begin;
set search_path = public, extensions;
select plan(10);
select id as unit from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12' \gset
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select public.create_visitor_pass(:'unit','Guest','guest',now(),now()+interval '1 day') as result \gset
select (:'result'::jsonb->>'pass_id') as pass \gset
select public.get_my_visitor_manual_code(:'pass') as code \gset
select matches(:'code'::text,'^[0-9]{6}$','six digits');
select is(public.get_my_visitor_manual_code(:'pass'),:'code','same code on reopen');
select throws_ok(format('select public.visitor_manual_entry(%L)',:'code'),'42501',null,'residents cannot look up codes');
select tests.clear_auth();
select is(public.get_visitor_pass_public(:'code','192.0.2.15')->>'status','not_found','short codes cannot open public links');
select is(public.get_visitor_pass_public(:'result'::jsonb->>'token','192.0.2.15')->>'status','active','original link still works');
update private.visitor_manual_codes set code='004296' where pass_id=:'pass';
select tests.authenticate_as('11111111-1111-1111-1111-111111111109','aal2');
select is(public.visitor_manual_entry('004296')->>'pass_id',:'pass','leading zeros preserved');
select is(public.visitor_manual_entry('004296',gen_random_uuid())->>'error','invalid_code','confirmation bound to preview');
select is(public.visitor_manual_entry('004296',:'pass')->>'action','check_out','check-in recorded');
select is(public.visitor_manual_entry('004296')->>'action','check_out','code supports exit preview');
do $$ begin
  for i in 1..16 loop perform public.visitor_manual_entry('wrong'); end loop;
end $$;
select is(public.visitor_manual_entry('004296')->>'error','rate_limited','failed attempts count');
select * from finish();
rollback;
