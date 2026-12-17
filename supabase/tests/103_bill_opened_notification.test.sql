begin;
set search_path = public, extensions;
select plan(5);

-- warga C-12 ...111 (head of the household); estate kir2, bills for a month that has none yet.
select is(
  private.run_auto_issue_for_estate('00000000-0000-0000-0000-000000000001', '2031-10-01'),
  60,
  'the October bills are issued'
);
select is(
  (select title from public.notifications
    where user_id = '11111111-1111-1111-1111-111111111111' and category = 'billing' and data ->> 'period' = '2031-10-01'),
  'Tagihan IPL Oktober 2031 sudah dibuka',
  'the resident is told which month is open'
);
select is(
  (select body from public.notifications
    where user_id = '11111111-1111-1111-1111-111111111111' and category = 'billing' and data ->> 'period' = '2031-10-01'),
  'Tagihan sebesar Rp 150.000 sudah dibuka untuk dibayar. Jatuh tempo 10 Oktober 2031.',
  'with the amount and the due date'
);
select is(
  (select link from public.notifications
    where user_id = '11111111-1111-1111-1111-111111111111' and category = 'billing' and data ->> 'period' = '2031-10-01'),
  '/tagihan',
  'and a link to the bills'
);
select is(
  (select push_requested from public.notifications
    where user_id = '11111111-1111-1111-1111-111111111111' and category = 'billing' and data ->> 'period' = '2031-10-01'),
  true,
  'and it is also sent as a push notification'
);

select * from finish();
rollback;
