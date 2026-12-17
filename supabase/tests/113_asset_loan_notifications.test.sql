begin;
set search_path = public, extensions;
select plan(16);

-- super_admin ...101, ketua_rw ...102, bendahara ...106 (the asset's PIC), sekretaris ...107, warga C-12 ...111; estate kir2.
do $$
declare
  v_asset uuid := gen_random_uuid();
begin
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.pic', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.sek', '11111111-1111-1111-1111-111111111107', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  insert into public.assets (id, estate_id, name, kind, total_quantity, requires_approval, max_days, rental_fee, pic_user_id)
  values (v_asset, '00000000-0000-0000-0000-000000000001', 'Tenda Uji Notifikasi', 'item', 5, true, 3, 0,
    '11111111-1111-1111-1111-111111111106');
  perform set_config('test.asset', v_asset::text, true);
end $$;

-- how many notifications of this category and title reached the user, and how many of them ask for a push
create function pg_temp.notices(p_user uuid, p_title text)
returns text
language sql
security definer
as $$
  select count(*)::text || '/' || count(*) filter (where push_requested)::text
  from public.notifications where user_id = p_user and category = 'loan' and title = p_title
$$;
grant execute on function pg_temp.notices(uuid, text) to public;

-- ---- a request for an asset that needs approval (no matrix rule) reaches its managers, with a push
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select set_config('test.loan_a', public.request_asset_loan(current_setting('test.asset')::uuid, 1, now() + interval '2 days', now() + interval '3 days', 'Acara RT')::text, true);
select is(pg_temp.notices(current_setting('test.rw')::uuid, 'Peminjaman Tenda Uji Notifikasi menunggu persetujuan'), '1/1', 'the Ketua is told, with a push');
select is(pg_temp.notices(current_setting('test.sek')::uuid, 'Peminjaman Tenda Uji Notifikasi menunggu persetujuan'), '1/1', 'the Sekretaris is told, with a push');
select is(pg_temp.notices(current_setting('test.super')::uuid, 'Peminjaman Tenda Uji Notifikasi menunggu persetujuan'), '1/1', 'the Admin Sistem is told, with a push');
select is(pg_temp.notices(current_setting('test.pic')::uuid, 'Peminjaman Tenda Uji Notifikasi menunggu persetujuan'), '1/1', 'the asset''s PIC is told, with a push');
select is(pg_temp.notices(current_setting('test.warga')::uuid, 'Peminjaman Tenda Uji Notifikasi menunggu persetujuan'), '0/0', 'the borrower is not told of their own request');

-- ---- the decision reaches the borrower, with a push
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select lives_ok(format($$select public.decide_asset_loan(%L, 'approve')$$, current_setting('test.loan_a')), 'the Sekretaris approves');
select is(pg_temp.notices(current_setting('test.warga')::uuid, 'Peminjaman disetujui'), '1/1', 'the borrower hears the approval, with a push');

select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select set_config('test.loan_b', public.request_asset_loan(current_setting('test.asset')::uuid, 1, now() + interval '5 days', now() + interval '6 days', 'Acara lain')::text, true);
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select lives_ok(format($$select public.decide_asset_loan(%L, 'reject', 'Sudah dipakai')$$, current_setting('test.loan_b')), 'the Sekretaris rejects another one');
select is(pg_temp.notices(current_setting('test.warga')::uuid, 'Peminjaman ditolak'), '1/1', 'the borrower hears the rejection, with a push');

-- ---- with a matrix for loans the list can show where a request stands, and who may act
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_approval_rules('asset_loan', '[{"amount_from":0,"amount_to":null,"levels":["ketua_rw","sekretaris"]}]'::jsonb);
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select set_config('test.loan_c', public.request_asset_loan(current_setting('test.asset')::uuid, 1, now() + interval '8 days', now() + interval '9 days', 'Dengan matriks')::text, true);

create function pg_temp.state(p_loan uuid)
returns text
language sql
security definer
as $$
  select coalesce((
    select (e ->> 'level_done') || '/' || (e -> 'next_approvers' -> 0 ->> 'name') || '/' || (e ->> 'can_decide') || '/' || (e ->> 'approved_by_me')
    from jsonb_array_elements(public.get_asset_loan_approvals(array[p_loan])) e limit 1), 'none')
$$;
grant execute on function pg_temp.state(uuid) to public;

select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select is(pg_temp.state(current_setting('test.loan_c')::uuid), '0/Ketua Paguyuban/true/false', 'before any decision the Ketua is next and may act');
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select is(pg_temp.state(current_setting('test.loan_c')::uuid), '0/Ketua Paguyuban/false/false', 'the Sekretaris sees the request but cannot act yet');
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.decide_asset_loan(current_setting('test.loan_c')::uuid, 'approve');
select is(pg_temp.state(current_setting('test.loan_c')::uuid), '1/Sekretaris/false/true', 'after approving, the Ketua sees level 2 waiting and may not act again');
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select is(pg_temp.state(current_setting('test.loan_c')::uuid), '1/Sekretaris/true/false', 'the Sekretaris may now take level 2');
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(pg_temp.state(current_setting('test.loan_c')::uuid), '1/Sekretaris/false/false', 'the borrower sees the progress and cannot decide');
select is(public.get_asset_loan_approvals(array[current_setting('test.loan_a')::uuid]), '[]'::jsonb, 'a loan that is no longer requested is not listed');
select tests.authenticate_as('11111111-1111-1111-1111-111111111109'::uuid, 'aal1');
select is(public.get_asset_loan_approvals(array[current_setting('test.loan_c')::uuid]), '[]'::jsonb, 'a guard, who is not on the board nor the borrower, sees nothing');

select tests.clear_auth();
select * from finish();
rollback;
