begin;
set search_path = public, extensions;
select plan(43);

-- Seeded estate KIR 2: sekretaris 107, bendahara 106, ketua_rw 102, ketua_rt 103/104/105, security 109, resident C-12 111.
insert into public.estates (id, name, slug, short_code)
values ('a5200000-0000-4000-8000-000000000002', 'Estate Tiket Lain', 'ticket-other', 'TKTB');
insert into public.facilities (id, estate_id, name, type)
values ('a5200000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000001', 'Pompa Air Utama', 'water_pump');
insert into public.vendors (id, estate_id, name, category)
values ('a5200000-0000-4000-8000-000000000021', '00000000-0000-0000-0000-000000000001', 'CV Teknik Air', 'water'),
  ('a5200000-0000-4000-8000-000000000022', 'a5200000-0000-4000-8000-000000000002', 'CV Lain Estate', 'water');
insert into public.vendors (id, estate_id, name, category, status)
values ('a5200000-0000-4000-8000-000000000023', '00000000-0000-0000-0000-000000000001', 'CV Diblokir', 'water', 'blocked');

select set_config('test.t_unit', (select id::text from public.units
  where label = 'C-12' and estate_id = '00000000-0000-0000-0000-000000000001'), true);
select set_config('test.t_rt', (select rt_id::text from public.units where id = current_setting('test.t_unit')::uuid), true);
select set_config('test.t_rt_head', (select user_id::text from public.user_roles
  where estate_id = '00000000-0000-0000-0000-000000000001' and role = 'ketua_rt'
    and rt_id = current_setting('test.t_rt')::uuid and revoked_at is null limit 1), true);

select ok(not has_table_privilege('authenticated', 'public.maintenance_tickets', 'insert'), 'tickets are written only through RPCs');
select ok(not has_table_privilege('authenticated', 'public.ticket_events', 'insert'), 'timeline events are written only through RPCs');

-- A resident cannot open or read tickets.
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select throws_ok($$select public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000101', 'Lampu mati', null, null, 'medium')$$,
  '42501', 'common.forbidden', 'a resident cannot open a ticket');
select tests.clear_auth();

-- Security opens a ticket, but cannot assign vendor or budget.
select tests.authenticate_as('11111111-1111-1111-1111-111111111109', 'aal1');
select lives_ok($$select public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000101', 'Lampu pos mati', 'Mati sejak semalam',
  'a5200000-0000-4000-8000-000000000011', 'high')$$, 'security can open a ticket');
select is(public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000101', 'Lampu pos mati', 'Mati sejak semalam',
  'a5200000-0000-4000-8000-000000000011', 'high'), 'a5200000-0000-4000-8000-000000000101'::uuid, 'creating twice with one id is idempotent');
select throws_ok($$select public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000102', 'Dengan vendor', null, null, 'low',
  null, 'a5200000-0000-4000-8000-000000000021')$$, '42501', 'common.forbidden', 'security cannot pick a vendor');
select is((select count(*) from public.maintenance_tickets), 1::bigint, 'security reads its own ticket');
select throws_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000101', 'in_progress', null)$$,
  '42501', 'common.forbidden', 'security cannot move a ticket along');
select tests.clear_auth();
select is((select count(*) from public.notifications where user_id = '11111111-1111-1111-1111-111111111107'
  and data->>'ticket_id' = 'a5200000-0000-4000-8000-000000000101'), 1::bigint, 'the secretary is told about a security ticket');

-- Board members need MFA; references must belong to the estate.
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal1');
select throws_ok($$select public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000103', 'Tanpa MFA', null, null, 'low')$$,
  '42501', 'common.forbidden', 'board ticket creation requires MFA');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select throws_ok($$select public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000103', 'Vendor asing', null, null, 'low',
  null, 'a5200000-0000-4000-8000-000000000022')$$, 'P0001', 'maintenance.invalid_reference', 'a vendor of another estate is rejected');
select throws_ok($$select public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000103', 'Vendor diblokir', null, null, 'low',
  null, 'a5200000-0000-4000-8000-000000000023')$$, 'P0001', 'maintenance.invalid_reference', 'a blocked vendor cannot be assigned');
select throws_ok($$select public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000103', 'Penanggung warga', null, null, 'low',
  '11111111-1111-1111-1111-111111111111')$$, 'P0001', 'maintenance.invalid_reference', 'a resident cannot be the assignee');
select throws_ok($$select public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000103', 'Foto palsu', null, null, 'low',
  null, null, null, array['00000000-0000-0000-0000-000000000001/tickets/a5200000-0000-4000-8000-000000000103/none.jpg'])$$,
  'P0001', 'maintenance.invalid_photo', 'photos must exist in storage');
select lives_ok($$select public.create_maintenance_ticket('a5200000-0000-4000-8000-000000000103', 'Pompa air bocor', 'Bocor di sambungan',
  'a5200000-0000-4000-8000-000000000011', 'urgent', '11111111-1111-1111-1111-111111111106', 'a5200000-0000-4000-8000-000000000021', 900000)$$,
  'the secretary opens a fully assigned ticket');
select tests.clear_auth();
select is((select count(*) from public.notifications where user_id = '11111111-1111-1111-1111-111111111106'
  and data->>'ticket_id' = 'a5200000-0000-4000-8000-000000000103'), 1::bigint, 'the assignee is notified');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');

-- Status machine.
select throws_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000103', 'done', 'Selesai')$$,
  'P0001', 'maintenance.invalid_status', 'an open ticket cannot jump to done');
select throws_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000103', 'scheduled', null)$$,
  'P0001', 'maintenance.schedule_required', 'scheduling needs a date');
select lives_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000103', 'scheduled', null, null, null, now() + interval '2 days')$$,
  'a ticket can be scheduled');
select tests.clear_auth();

-- The assignee (treasurer) can start the work, an unrelated board member cannot.
select tests.authenticate_as(current_setting('test.t_rt_head')::uuid, 'aal2');
select throws_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000103', 'in_progress', null)$$,
  '42501', 'common.forbidden', 'an unrelated RT head cannot manage the ticket');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select lives_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000103', 'in_progress', null)$$,
  'the assignee starts the work');
select throws_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000103', 'done', null, 750000)$$,
  'P0001', 'maintenance.note_required', 'completion needs a note');
select throws_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000103', 'done', 'Beres', 750000,
  array['00000000-0000-0000-0000-000000000001/tickets/a5200000-0000-4000-8000-000000000103/missing.jpg'])$$,
  'P0001', 'maintenance.invalid_photo', 'after photos must exist');
select tests.clear_auth();
insert into storage.objects (bucket_id, name, owner_id)
values ('media', '00000000-0000-0000-0000-000000000001/tickets/a5200000-0000-4000-8000-000000000103/a5200000-0000-4000-8000-0000000000f1.jpg',
  '11111111-1111-1111-1111-111111111106');
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select lives_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000103', 'done', 'Pipa diganti', 750000,
  array['00000000-0000-0000-0000-000000000001/tickets/a5200000-0000-4000-8000-000000000103/a5200000-0000-4000-8000-0000000000f1.jpg'])$$,
  'the assignee completes the ticket with an actual cost and photo');
select is((select count(*) from public.ticket_events where ticket_id = 'a5200000-0000-4000-8000-000000000103'), 4::bigint,
  'every step is on the timeline');
select throws_ok($$select public.update_ticket_status('a5200000-0000-4000-8000-000000000103', 'cancelled', 'Salah')$$,
  'P0001', 'maintenance.invalid_status', 'a finished ticket is final');
select tests.clear_auth();

-- Expense posting reuses the cash RPC (roles and approval threshold).
select set_config('test.t_cat', (select id::text from public.cash_categories
  where estate_id = '00000000-0000-0000-0000-000000000001' and code = 'maintenance'), true);
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select throws_ok($$select public.record_ticket_expense('a5200000-0000-4000-8000-000000000103',
  '00000000-0000-0000-0000-000000000701', current_setting('test.t_cat')::uuid)$$,
  '42501', 'finance.insufficient_permission', 'only the treasurer posts the expense');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select throws_ok($$select public.record_ticket_expense('a5200000-0000-4000-8000-000000000101',
  '00000000-0000-0000-0000-000000000701', current_setting('test.t_cat')::uuid)$$,
  'P0001', 'maintenance.expense_unavailable', 'an unfinished ticket has no expense');
select lives_ok($$select public.record_ticket_expense('a5200000-0000-4000-8000-000000000103',
  '00000000-0000-0000-0000-000000000701', current_setting('test.t_cat')::uuid)$$, 'the treasurer posts the ticket cost');
select is((select status::text || ':' || amount::text || ':' || (vendor_id = 'a5200000-0000-4000-8000-000000000021')::text
  from public.cash_transactions where maintenance_ticket_id = 'a5200000-0000-4000-8000-000000000103'),
  'posted:750000:true', 'the expense is linked to the ticket and vendor');
select throws_ok($$select public.record_ticket_expense('a5200000-0000-4000-8000-000000000103',
  '00000000-0000-0000-0000-000000000701', current_setting('test.t_cat')::uuid)$$,
  'P0001', 'maintenance.expense_exists', 'the expense cannot be posted twice');
select tests.clear_auth();

-- Cash links must stay inside the estate.
select throws_ok($$insert into public.cash_transactions (estate_id, cash_account_id, category_id, direction, amount, trx_date, description, vendor_id)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000701', current_setting('test.t_cat')::uuid,
  'out', 1000, current_date, 'Silang estate', 'a5200000-0000-4000-8000-000000000022')$$,
  'P0001', 'common.invalid_input', 'a cash transaction cannot reference another estate vendor');

-- Report to ticket and back.
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select public.create_report('a5200000-0000-4000-8000-000000000201', current_setting('test.t_unit')::uuid, 'street_light',
  'Lampu jalan mati total', 'Gelap di tikungan', null, 'private', '{}');
select public.create_report('a5200000-0000-4000-8000-000000000202', current_setting('test.t_unit')::uuid, 'drainage',
  'Selokan tersumbat', 'Air meluap', null, 'private', '{}');
select throws_ok($$select public.convert_report_to_ticket('a5200000-0000-4000-8000-000000000201')$$,
  '42501', 'common.forbidden', 'a resident cannot convert a report');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.t_rt_head')::uuid, 'aal2');
select set_config('test.t_ticket1', public.convert_report_to_ticket('a5200000-0000-4000-8000-000000000201', 'high',
  'a5200000-0000-4000-8000-000000000011')::text, true);
select set_config('test.t_ticket2', public.convert_report_to_ticket('a5200000-0000-4000-8000-000000000202')::text, true);
select throws_ok($$select public.convert_report_to_ticket('a5200000-0000-4000-8000-000000000201')$$,
  'P0001', 'maintenance.report_not_convertible', 'a report converts only once');
select throws_ok($$select public.update_report_status('a5200000-0000-4000-8000-000000000201', 'in_progress', null)$$,
  'P0001', 'reports.invalid_status', 'a linked report is driven by its ticket');
select is((select ticket_id from public.get_report_ticket('a5200000-0000-4000-8000-000000000201')),
  current_setting('test.t_ticket1')::uuid, 'the report exposes its ticket');
select is((select report_id from public.get_ticket_report(current_setting('test.t_ticket1')::uuid)),
  'a5200000-0000-4000-8000-000000000201'::uuid, 'the ticket exposes its report');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select public.update_ticket_status(current_setting('test.t_ticket1')::uuid, 'in_progress', null);
select is((select status::text from public.list_reports('staff') where id = 'a5200000-0000-4000-8000-000000000201'), 'in_progress',
  'the report follows the ticket to in progress');
select lives_ok($$select count(*) from public.report_events$$, 'staff can read the report timeline');
select public.update_ticket_status(current_setting('test.t_ticket1')::uuid, 'done', 'Lampu diganti');
select public.update_ticket_status(current_setting('test.t_ticket2')::uuid, 'cancelled', 'Ternyata sudah dibersihkan warga');
select tests.clear_auth();
select is((select status::text || ':' || coalesce(resolution_note, '') from public.reports where id = 'a5200000-0000-4000-8000-000000000201'),
  'resolved:Lampu diganti', 'the report is resolved with the ticket completion note');
select is((select maintenance_ticket_id is null from public.reports where id = 'a5200000-0000-4000-8000-000000000202'), true,
  'a cancelled ticket frees its report');
select is((select count(*) from public.report_comments where report_id = 'a5200000-0000-4000-8000-000000000202' and is_internal),
  1::bigint, 'the cancellation reason stays as an internal note');
select is((select count(*) from public.notifications where category = 'report' and user_id = '11111111-1111-1111-1111-111111111111'
  and data->>'report_id' = 'a5200000-0000-4000-8000-000000000201'), 2::bigint, 'the reporter is told about each step');

select * from finish();
rollback;
