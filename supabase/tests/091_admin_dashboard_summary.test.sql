begin;
set search_path = public, extensions;
select plan(33);

-- Admin dashboard summary: counts only, estate scoped, each section null for a role that may not read it.

create temp table world (k text primary key, id uuid);
grant select on world to authenticated;

insert into public.estates (id, name, slug, short_code) values
  ('91000000-0000-4000-8000-00000000000a', 'Estate 91A', 'estate-91a', 'E91A'),
  ('91000000-0000-4000-8000-00000000000b', 'Estate 91B', 'estate-91b', 'E91B');

insert into public.rts (id, estate_id, number) values
  ('91000000-0000-4000-8000-0000000000a1', '91000000-0000-4000-8000-00000000000a', 1),
  ('91000000-0000-4000-8000-0000000000a2', '91000000-0000-4000-8000-00000000000a', 2),
  ('91000000-0000-4000-8000-0000000000b1', '91000000-0000-4000-8000-00000000000b', 1);
insert into public.blocks (id, estate_id, rt_id, code) values
  ('91000000-0000-4000-8000-0000000000c1', '91000000-0000-4000-8000-00000000000a', '91000000-0000-4000-8000-0000000000a1', 'A'),
  ('91000000-0000-4000-8000-0000000000c2', '91000000-0000-4000-8000-00000000000b', '91000000-0000-4000-8000-0000000000b1', 'B');
insert into public.units (id, estate_id, block_id, rt_id, number, label) values
  ('91000000-0000-4000-8000-0000000000d1', '91000000-0000-4000-8000-00000000000a', '91000000-0000-4000-8000-0000000000c1', '91000000-0000-4000-8000-0000000000a1', '1', 'A-1'),
  ('91000000-0000-4000-8000-0000000000d2', '91000000-0000-4000-8000-00000000000b', '91000000-0000-4000-8000-0000000000c2', '91000000-0000-4000-8000-0000000000b1', '1', 'B-1');

insert into world values
  ('admin', tests.create_user('admin91@kir2.test', '91000000-0000-4000-8000-00000000000a', array['super_admin']::public.app_role[])),
  ('rw', tests.create_user('rw91@kir2.test', '91000000-0000-4000-8000-00000000000a', array['ketua_rw']::public.app_role[])),
  ('rt1', tests.create_user('rt91@kir2.test', '91000000-0000-4000-8000-00000000000a', array['ketua_rt']::public.app_role[], '91000000-0000-4000-8000-0000000000a1')),
  ('bend', tests.create_user('bend91@kir2.test', '91000000-0000-4000-8000-00000000000a', array['bendahara']::public.app_role[])),
  ('sek', tests.create_user('sek91@kir2.test', '91000000-0000-4000-8000-00000000000a', array['sekretaris']::public.app_role[])),
  ('kord', tests.create_user('kord91@kir2.test', '91000000-0000-4000-8000-00000000000a', array['koordinator_security']::public.app_role[])),
  ('guard', tests.create_user('guard91@kir2.test', '91000000-0000-4000-8000-00000000000a', array['security']::public.app_role[])),
  ('warga', tests.create_user('warga91@kir2.test', '91000000-0000-4000-8000-00000000000a')),
  ('adminb', tests.create_user('adminb91@kir2.test', '91000000-0000-4000-8000-00000000000b', array['super_admin']::public.app_role[]));

-- Estate A data -------------------------------------------------------------------------------------------------------
insert into public.reports (estate_id, rt_id, reporter_id, category, title, description, status)
select '91000000-0000-4000-8000-00000000000a', rt, (select id from world where k = 'warga'), cat::public.report_category, 'Laporan ' || n, 'Deskripsi', st::public.report_status
from (values
  (1, '91000000-0000-4000-8000-0000000000a1'::uuid, 'cleanliness', 'new'),
  (2, '91000000-0000-4000-8000-0000000000a2'::uuid, 'cleanliness', 'in_progress'),
  (3, '91000000-0000-4000-8000-0000000000a1'::uuid, 'security', 'resolved'),
  (4, '91000000-0000-4000-8000-0000000000a2'::uuid, 'security', 'new')
) as v(n, rt, cat, st);
insert into public.reports (estate_id, rt_id, reporter_id, category, title, description, status)
select '91000000-0000-4000-8000-00000000000b', '91000000-0000-4000-8000-0000000000b1', (select id from world where k = 'adminb'), 'cleanliness', 'Laporan B' || g, 'Deskripsi', 'new'
from generate_series(1, 3) g;

insert into public.maintenance_tickets (estate_id, title, status) values
  ('91000000-0000-4000-8000-00000000000a', 'Tiket 1', 'open'),
  ('91000000-0000-4000-8000-00000000000a', 'Tiket 2', 'open'),
  ('91000000-0000-4000-8000-00000000000a', 'Tiket 3', 'done'),
  ('91000000-0000-4000-8000-00000000000b', 'Tiket B1', 'open'),
  ('91000000-0000-4000-8000-00000000000b', 'Tiket B2', 'open');

insert into public.panic_events (estate_id, unit_id, block_id, rt_id, triggered_by, status, cancel_window_ends_at, resolution_note) values
  ('91000000-0000-4000-8000-00000000000a', '91000000-0000-4000-8000-0000000000d1', '91000000-0000-4000-8000-0000000000c1', '91000000-0000-4000-8000-0000000000a1', (select id from world where k = 'warga'), 'active', now() + interval '1 minute', null),
  ('91000000-0000-4000-8000-00000000000a', '91000000-0000-4000-8000-0000000000d1', '91000000-0000-4000-8000-0000000000c1', '91000000-0000-4000-8000-0000000000a1', (select id from world where k = 'warga'), 'acknowledged', now() - interval '1 hour', null),
  ('91000000-0000-4000-8000-00000000000a', '91000000-0000-4000-8000-0000000000d1', '91000000-0000-4000-8000-0000000000c1', '91000000-0000-4000-8000-0000000000a1', (select id from world where k = 'warga'), 'resolved', now() - interval '2 hours', 'Selesai'),
  ('91000000-0000-4000-8000-00000000000b', '91000000-0000-4000-8000-0000000000d2', '91000000-0000-4000-8000-0000000000c2', '91000000-0000-4000-8000-0000000000b1', (select id from world where k = 'adminb'), 'active', now() + interval '1 minute', null);

insert into public.visitor_logs (estate_id, unit_id, rt_id, visitor_type, status, visitor_name, check_in_at) values
  ('91000000-0000-4000-8000-00000000000a', '91000000-0000-4000-8000-0000000000d1', '91000000-0000-4000-8000-0000000000a1', 'guest', 'checked_in', 'Tamu 1', now() - interval '1 hour'),
  ('91000000-0000-4000-8000-00000000000a', '91000000-0000-4000-8000-0000000000d1', '91000000-0000-4000-8000-0000000000a1', 'guest', 'checked_in', 'Tamu 2', now() - interval '25 hours'),
  ('91000000-0000-4000-8000-00000000000a', '91000000-0000-4000-8000-0000000000d1', '91000000-0000-4000-8000-0000000000a1', 'guest', 'checked_out', 'Tamu 3', now() - interval '3 hours'),
  ('91000000-0000-4000-8000-00000000000b', '91000000-0000-4000-8000-0000000000d2', '91000000-0000-4000-8000-0000000000b1', 'guest', 'checked_in', 'Tamu B', now() - interval '1 hour');

insert into public.security_shifts (estate_id, user_id, shift_date, start_at, end_at, status) values
  ('91000000-0000-4000-8000-00000000000a', (select id from world where k = 'guard'), current_date, now() - interval '1 hour', now() + interval '1 hour', 'on_duty'),
  ('91000000-0000-4000-8000-00000000000a', (select id from world where k = 'guard'), current_date + 1, now() + interval '20 hours', now() + interval '28 hours', 'scheduled');

-- Super admin ---------------------------------------------------------------------------------------------------------
select tests.authenticate_as((select id from world where k = 'admin'), 'aal2');
select is(public.get_admin_dashboard_summary() -> 'reports', '{"new":2,"in_progress":1,"resolved":1,"rejected":0}'::jsonb,
  'super_admin sees estate-wide report counts and none of estate B');
select is(public.get_admin_dashboard_summary() -> 'tickets', '{"open":2,"scheduled":0,"in_progress":0,"done":1,"cancelled":0}'::jsonb,
  'super_admin sees only this estate''s tickets');
select is(public.get_admin_dashboard_summary() -> 'panic', '{"active":1,"acknowledged":1}'::jsonb, 'open panic events only, this estate only');
select is(public.get_admin_dashboard_summary() -> 'visitors', '{"inside":2,"overdue":1}'::jsonb, 'visitors inside, with the 24 h overdue count');
select is(public.get_admin_dashboard_summary() -> 'guards', '{"on_duty":1}'::jsonb, 'only the shift that is on now counts');
select tests.clear_auth();

-- The same call without MFA: report and panic data need aal2 everywhere else too
select tests.authenticate_as((select id from world where k = 'admin'), 'aal1');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'reports'), 'null', 'reports are null without aal2');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'panic'), 'null', 'panic is null without aal2');
select is(public.get_admin_dashboard_summary() -> 'tickets', '{"open":2,"scheduled":0,"in_progress":0,"done":1,"cancelled":0}'::jsonb, 'tickets do not need aal2 (their RLS does not)');
select tests.clear_auth();

-- Ketua RW (same visibility as super_admin on these sections)
select tests.authenticate_as((select id from world where k = 'rw'), 'aal2');
select is(public.get_admin_dashboard_summary() -> 'reports', '{"new":2,"in_progress":1,"resolved":1,"rejected":0}'::jsonb, 'ketua_rw sees all reports of the estate');
select is(public.get_admin_dashboard_summary() -> 'visitors', '{"inside":2,"overdue":1}'::jsonb, 'ketua_rw sees visitors inside');
select tests.clear_auth();

-- Ketua RT: reports limited to their own RT, no visitors or guards
select tests.authenticate_as((select id from world where k = 'rt1'), 'aal2');
select is(public.get_admin_dashboard_summary() -> 'reports', '{"new":1,"in_progress":0,"resolved":1,"rejected":0}'::jsonb, 'ketua_rt sees reports of their RT only');
select is(public.get_admin_dashboard_summary() -> 'panic', '{"active":1,"acknowledged":1}'::jsonb, 'ketua_rt reads panic like /admin/panic');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'visitors'), 'null', 'ketua_rt gets no visitor section');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'guards'), 'null', 'ketua_rt gets no guards section');
select tests.clear_auth();

-- Bendahara: tickets only
select tests.authenticate_as((select id from world where k = 'bend'), 'aal2');
select is(public.get_admin_dashboard_summary() -> 'tickets', '{"open":2,"scheduled":0,"in_progress":0,"done":1,"cancelled":0}'::jsonb, 'bendahara sees tickets');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'reports'), 'null', 'bendahara gets no reports section');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'panic'), 'null', 'bendahara gets no panic section');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'visitors'), 'null', 'bendahara gets no visitor section');
select tests.clear_auth();

-- Sekretaris: reports and tickets, nothing security
select tests.authenticate_as((select id from world where k = 'sek'), 'aal2');
select is(public.get_admin_dashboard_summary() -> 'reports', '{"new":2,"in_progress":1,"resolved":1,"rejected":0}'::jsonb, 'sekretaris sees all reports');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'tickets'), 'object', 'sekretaris sees tickets');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'panic'), 'null', 'sekretaris gets no panic section');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'guards'), 'null', 'sekretaris gets no guards section');
select tests.clear_auth();

-- Koordinator security: security reports only, panic, visitors, guards; no tickets
select tests.authenticate_as((select id from world where k = 'kord'), 'aal2');
select is(public.get_admin_dashboard_summary() -> 'reports', '{"new":1,"in_progress":0,"resolved":1,"rejected":0}'::jsonb, 'koordinator_security sees security-category reports only');
select is(public.get_admin_dashboard_summary() -> 'panic', '{"active":1,"acknowledged":1}'::jsonb, 'koordinator_security reads panic');
select is(public.get_admin_dashboard_summary() -> 'visitors', '{"inside":2,"overdue":1}'::jsonb, 'koordinator_security sees visitors inside');
select is(public.get_admin_dashboard_summary() -> 'guards', '{"on_duty":1}'::jsonb, 'koordinator_security sees guards on duty');
select is(jsonb_typeof(public.get_admin_dashboard_summary() -> 'tickets'), 'null', 'koordinator_security gets no tickets section');
select tests.clear_auth();

-- Cross-estate: the other estate's admin sees only its own rows
select tests.authenticate_as((select id from world where k = 'adminb'), 'aal2');
select is(public.get_admin_dashboard_summary() -> 'reports', '{"new":3,"in_progress":0,"resolved":0,"rejected":0}'::jsonb, 'estate B sees only estate B reports');
select is(public.get_admin_dashboard_summary() -> 'tickets', '{"open":2,"scheduled":0,"in_progress":0,"done":0,"cancelled":0}'::jsonb, 'estate B sees only estate B tickets');
select is(public.get_admin_dashboard_summary() -> 'visitors', '{"inside":1,"overdue":0}'::jsonb, 'estate B sees only its own visitor');
select tests.clear_auth();

-- Refusals
select tests.authenticate_as((select id from world where k = 'warga'), 'aal2');
select throws_ok($$select public.get_admin_dashboard_summary()$$, '42501', 'common.forbidden', 'a resident cannot call it');
select tests.clear_auth();
select tests.authenticate_as((select id from world where k = 'guard'), 'aal2');
select throws_ok($$select public.get_admin_dashboard_summary()$$, '42501', 'common.forbidden', 'a guard (not a board role) cannot call it');
select tests.clear_auth();

set local role anon;
select throws_ok($$select public.get_admin_dashboard_summary()$$, '42501', null, 'anon cannot execute it');
reset role;

select * from finish();
rollback;
