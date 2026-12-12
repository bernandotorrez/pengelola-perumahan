begin;
set search_path = public, extensions;
select plan(9);

-- Seeded guards: 109 (security1) and 110 (security2). The guard screen at /security/perawatan relies on these reads.
insert into public.facilities (id, estate_id, name, type)
values ('a6700000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000001', 'Pos Jaga Utama', 'security_post');

select tests.authenticate_as('11111111-1111-1111-1111-111111111109', 'aal1');
select lives_ok($$select public.create_maintenance_ticket('a6700000-0000-4000-8000-000000000101', 'Lampu gerbang mati', 'Gelap sejak malam',
  'a6700000-0000-4000-8000-000000000011', 'high')$$, 'guard one reports a problem');
select is((select count(*)::int from public.facilities where id = 'a6700000-0000-4000-8000-000000000011'), 1,
  'a guard can read facilities to pick one in the form');
select tests.authenticate_as('11111111-1111-1111-1111-111111111110', 'aal1');
select lives_ok($$select public.create_maintenance_ticket('a6700000-0000-4000-8000-000000000102', 'Pagar belakang miring', null, null, 'medium')$$,
  'guard two reports another problem');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111109', 'aal1');
select is((select array_agg(id::text order by id::text) from public.maintenance_tickets where created_by = auth.uid()),
  array['a6700000-0000-4000-8000-000000000101'], 'a guard reads back only the tickets they created');
select is((select count(*)::int from public.maintenance_tickets where id = 'a6700000-0000-4000-8000-000000000102'), 0,
  'a guard cannot read a ticket opened by another guard');
select is((select count(*)::int from public.ticket_events where ticket_id = 'a6700000-0000-4000-8000-000000000101' and to_status = 'open'), 1,
  'the guard sees the timeline of their own ticket');
select is((select count(*)::int from public.ticket_events where ticket_id = 'a6700000-0000-4000-8000-000000000102'), 0,
  'the timeline of another guard ticket stays hidden');
select throws_ok($$select public.update_ticket_status('a6700000-0000-4000-8000-000000000101', 'cancelled', 'Batal')$$,
  '42501', 'common.forbidden', 'a guard still cannot move their ticket along');
select tests.clear_auth();

-- The coordinator needs MFA to open tickets, even though the role can already read them.
select tests.authenticate_as('11111111-1111-1111-1111-111111111108', 'aal1');
select throws_ok($$select public.create_maintenance_ticket('a6700000-0000-4000-8000-000000000103', 'Tanpa MFA', null, null, 'low')$$,
  '42501', 'common.forbidden', 'a coordinator without MFA cannot open a ticket');
select tests.clear_auth();

select * from finish();
rollback;
