begin;
set search_path = public, extensions;
select plan(9);

insert into public.estates (id, name, slug, short_code) values
  ('80000000-0000-4000-8000-000000000001', 'Seed Estate', 'seed-80', 'SEED80');

select is((select count(*)::int from public.estate_settings where estate_id = '80000000-0000-4000-8000-000000000001'), 0,
  'a bare estate has no settings yet');
select lives_ok($$select private.seed_estate_defaults('80000000-0000-4000-8000-000000000001')$$, 'seeding works');
select is((select count(*)::int from public.estate_settings where estate_id = '80000000-0000-4000-8000-000000000001'), 1, 'settings are seeded');
select is((select count(*)::int from public.cash_categories where estate_id = '80000000-0000-4000-8000-000000000001' and is_system), 18,
  '18 system cash categories');
select is((select count(*)::int from public.cash_categories where estate_id = '80000000-0000-4000-8000-000000000001' and direction = 'in'), 8,
  'of which 7 income categories');
select is((select count(*)::int from public.document_folders where estate_id = '80000000-0000-4000-8000-000000000001'), 8, '8 document folders');
select lives_ok($$select private.seed_estate_defaults('80000000-0000-4000-8000-000000000001')$$, 'seeding twice is fine');
select is((select count(*)::int from public.cash_categories where estate_id = '80000000-0000-4000-8000-000000000001'), 18, 'and creates no duplicates');

-- Same result as the estate the seed file built for KIR 2 (names may differ only for folders the old script named differently)
select is(
  (select array_agg(direction || ':' || code order by direction, code) from public.cash_categories where estate_id = '80000000-0000-4000-8000-000000000001'),
  (select array_agg(direction || ':' || code order by direction, code) from public.cash_categories where estate_id = '00000000-0000-0000-0000-000000000001'),
  'the same cash categories as the development KIR 2 estate'
);

select * from finish();
rollback;
