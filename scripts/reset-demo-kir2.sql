-- Wipes the demo estate demo-kir2 (staging project ONLY) so scripts/seed-demo-kir2.sql can start from nothing.
--
-- You do NOT need this just to run the seed again: the seed is idempotent, only fills in what is missing and resets
-- the password of the demo accounts. Use this script when you want the estate empty again, for instance to drop
-- the bills, loans, levies and approvals that were created while testing.
--
-- Safe by default: as it stands it only REPORTS what it would delete. To delete, change v_execute to true.
-- Run it in the Supabase SQL Editor of the STAGING project. Never against production.
-- The result is a table named "hasil" at the bottom of the editor: with v_execute false it starts with LAPORAN SAJA,
-- after a real delete it ends with SELESAI.
--
-- Removes: every row of the estate demo-kir2 (all tables with an estate_id, financial rows included: a demo estate
-- holds no real money), the estate itself, and the demo accounts (<name>@demo-kir2.test).
-- Keeps: other estates and their accounts, the Vault identity keys and everything else of the project.
-- Refuses to run when the estate also has accounts that are not demo accounts (a real person who joined the demo
-- estate), unless you set v_delete_real_accounts to true: their sign-in accounts are then deleted too and they have
-- to register again.

-- The SQL Editor does not show NOTICE messages, so the report is returned as a result table at the end.
create temp table if not exists pg_temp.demo_kir2_report (line_no serial, info text);
truncate pg_temp.demo_kir2_report;

do $reset$
declare
  v_execute boolean := false;               -- true = delete for real
  v_delete_real_accounts boolean := false;  -- true = also delete non-demo accounts that belong to the estate

  v_estate uuid;
  v_real text[];
  v_user_ids uuid[];
  v_table text;
  v_tables text[];
  v_count bigint;
  v_deleted bigint;
  v_left bigint;
  v_pass int := 0;
begin
  select id into v_estate from public.estates where slug = 'demo-kir2';
  if v_estate is null then
    insert into pg_temp.demo_kir2_report (info) values ('Perumahan demo-kir2 tidak ada. Tidak ada yang perlu dihapus; jalankan seed-demo-kir2.sql.');
    return;
  end if;

  select array_agg(u.email order by u.email) into v_real
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.estate_id = v_estate and u.email not like '%@demo-kir2.test';
  if v_real is not null and not v_delete_real_accounts then
    raise exception 'Perumahan demo-kir2 berisi akun yang bukan akun demo: %. Pindahkan atau hapus akun itu lebih dulu, atau ubah v_delete_real_accounts menjadi true (akun masuk mereka ikut dihapus; mereka bisa mendaftar ulang).', v_real;
  end if;

  select array_agg(distinct u.id) into v_user_ids
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.email like '%@demo-kir2.test' or (v_delete_real_accounts and p.estate_id = v_estate);

  select array_agg(c.table_name order by c.table_name) into v_tables
  from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
  where c.table_schema = 'public' and c.column_name = 'estate_id';

  insert into pg_temp.demo_kir2_report (info) values (format('Perumahan demo-kir2 (%s): %s akun demo akan dihapus.', v_estate, coalesce(array_length(v_user_ids, 1), 0)));
  foreach v_table in array v_tables loop
    execute format('select count(*) from public.%I where estate_id = $1', v_table) into v_count using v_estate;
    if v_count > 0 then
      insert into pg_temp.demo_kir2_report (info) values (format('  %s: %s baris', v_table, v_count));
    end if;
  end loop;

  if not v_execute then
    insert into pg_temp.demo_kir2_report (info) values ('LAPORAN SAJA: belum ada yang dihapus. Ubah v_execute menjadi true lalu jalankan lagi untuk menghapus.');
    return;
  end if;

  -- Rows are deleted table by table; the guards that refuse deletes (finance, audit) are switched off for the
  -- duration of this one transaction and back on at the end. A table whose rows are still referenced is retried
  -- on the next pass, so the foreign keys settle without having to know their order.
  foreach v_table in array v_tables loop
    execute format('alter table public.%I disable trigger user', v_table);
  end loop;

  loop
    v_pass := v_pass + 1;
    v_left := 0;
    foreach v_table in array v_tables loop
      begin
        execute format('delete from public.%I where estate_id = $1', v_table) using v_estate;
      exception when foreign_key_violation then
        execute format('select count(*) from public.%I where estate_id = $1', v_table) into v_count using v_estate;
        v_left := v_left + v_count;
      end;
    end loop;
    exit when v_left = 0;
    if v_pass >= 30 then
      raise exception 'Masih ada % baris yang tidak bisa dihapus setelah % putaran. Tidak ada yang berubah.', v_left, v_pass;
    end if;
  end loop;

  -- Deferred constraints must settle before a table can be altered again.
  set constraints all immediate;
  foreach v_table in array v_tables loop
    execute format('alter table public.%I enable trigger user', v_table);
  end loop;

  delete from public.estates where id = v_estate;
  if v_user_ids is not null then
    delete from auth.users where id = any (v_user_ids);
  end if;
  insert into pg_temp.demo_kir2_report (info) values (format('SELESAI: perumahan dan akun demo dihapus dalam %s putaran. Jalankan seed-demo-kir2.sql untuk mengisi ulang.', v_pass));
end
$reset$;

select info as hasil from pg_temp.demo_kir2_report order by line_no;
