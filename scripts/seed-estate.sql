\set ON_ERROR_STOP on
begin;

insert into public.estates (name, slug, short_code)
values (:'estate_name', :'estate_slug', :'estate_short_code')
on conflict (slug) do nothing;

select id as estate_id
from public.estates
where slug = :'estate_slug' and short_code = :'estate_short_code'
for update
\gset

insert into public.estate_settings (estate_id)
values (:'estate_id')
on conflict (estate_id) do nothing;

insert into public.cash_categories (estate_id, direction, code, name, is_system, sort_order)
select :'estate_id'::uuid, c.direction::public.cash_direction, c.code, c.name, true, c.sort_order
from (
  values
    ('in', 'ipl', 'Iuran Pengelolaan Lingkungan (IPL)', 1),
    ('in', 'levy', 'Iuran Insidental', 2),
    ('in', 'asset_rental', 'Sewa Aset & Fasilitas', 3),
    ('in', 'unit_deposit_in', 'Titipan / Kelebihan Bayar Warga', 4),
    ('in', 'transfer_in', 'Transfer Masuk Antar Kas', 5),
    ('in', 'donation', 'Sumbangan', 6),
    ('in', 'other_in', 'Pemasukan Lainnya', 7),
    ('out', 'unit_deposit_out', 'Pemakaian Deposit Warga (Reklasifikasi)', 1),
    ('out', 'transfer_out', 'Transfer Keluar Antar Kas', 2),
    ('out', 'security_salary', 'Gaji Security', 3),
    ('out', 'cleaning', 'Kebersihan & Sampah', 4),
    ('out', 'utilities', 'Listrik & Air Fasum', 5),
    ('out', 'maintenance', 'Perbaikan & Perawatan', 6),
    ('out', 'events', 'Kegiatan Warga', 7),
    ('out', 'admin', 'Administrasi & Kesekretariatan', 8),
    ('out', 'social', 'Sosial (Duka / Sakit)', 9),
    ('out', 'other_out', 'Pengeluaran Lainnya', 10)
) as c(direction, code, name, sort_order)
on conflict (estate_id, code) where code is not null do nothing;

insert into public.document_folders (estate_id, name, system_code, default_access, sort_order)
select :'estate_id'::uuid, f.name, f.system_code, f.default_access::public.doc_access_level, f.sort_order
from (
  values
    ('Laporan Keuangan', 'finance_reports', 'residents', 1),
    ('Notulen Rapat', 'minutes', 'board', 2),
    ('Peraturan & Tata Tertib', 'bylaws', 'residents', 3),
    ('Surat Keputusan (SK)', 'decrees', 'board', 4),
    ('Surat Menyurat', 'letters', 'board', 5),
    ('Formulir Warga', 'forms', 'residents', 6),
    ('Kontrak Vendor', 'contracts', 'board', 7),
    ('Lainnya', 'other', 'board', 8)
) as f(name, system_code, default_access, sort_order)
on conflict (estate_id, system_code) where system_code is not null do nothing;

commit;
