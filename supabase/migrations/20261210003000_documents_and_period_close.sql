-- Migration 003000: Document repository, 5 financial reports RPC & monthly period close (docs/01 F02, 04 §18, 05 §4 & §6, 07 §2.2 & §2.7, T1.22)

-- 1. Document tables (docs/04 §18)
create table public.document_folders (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  parent_id uuid references public.document_folders(id),
  name text not null,
  system_code text,
  default_access public.doc_access_level not null default 'board',
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  unique (estate_id, parent_id, name)
);
create unique index document_folders_code_uidx on public.document_folders (estate_id, system_code) where system_code is not null;
create index document_folders_parent_idx on public.document_folders (parent_id);
alter table public.document_folders enable row level security;
revoke all on table public.document_folders from anon, authenticated;
grant select, insert, update on table public.document_folders to authenticated;

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  folder_id uuid not null references public.document_folders(id),
  title text not null check (char_length(title) between 2 and 200),
  description text,
  tags text[] not null default '{}',
  access_level public.doc_access_level not null,
  access_roles public.app_role[] not null default '{}',
  current_version integer not null default 1,
  file_path text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes <= 20971520),
  doc_date date,
  uploaded_by uuid references auth.users(id) default auth.uid(),
  archived_at timestamptz,
  search tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (access_level <> 'restricted' or cardinality(access_roles) > 0)
);
create index documents_folder_idx on public.documents (folder_id, created_at desc) where archived_at is null;
create index documents_estate_access_idx on public.documents (estate_id, access_level);
create index documents_search_idx on public.documents using gin (search);
create index documents_uploaded_by_idx on public.documents (uploaded_by);
alter table public.documents enable row level security;
alter table public.documents force row level security;
revoke all on table public.documents from anon, authenticated;
grant select, insert, update on table public.documents to authenticated;

create or replace function private.documents_fill_search()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search := to_tsvector(
    'simple',
    coalesce(new.title, '') || ' ' || coalesce(new.description, '') || ' ' || array_to_string(coalesce(new.tags, '{}'::text[]), ' ')
  );
  return new;
end;
$$;

create trigger documents_fill_search before insert or update on public.documents for each row execute function private.documents_fill_search();
create trigger set_updated_at before update on public.documents for each row execute function private.set_updated_at();

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  document_id uuid not null references public.documents(id),
  version integer not null,
  file_path text not null,
  mime_type text not null,
  size_bytes bigint not null,
  uploaded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (document_id, version)
);
alter table public.document_versions enable row level security;
alter table public.document_versions force row level security;
revoke all on table public.document_versions from anon, authenticated;
grant select, insert on table public.document_versions to authenticated;

alter table public.finance_periods add constraint finance_periods_doc_fk
  foreign key (report_document_id) references public.documents(id);
create index finance_periods_doc_idx on public.finance_periods (report_document_id);

-- 2. RLS Policies (docs/05 §4 lines 181-182)
create policy document_folders_select on public.document_folders
  for select to authenticated
  using (estate_id = (select private.estate_id()));

create policy document_folders_write on public.document_folders
  for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_any_role(array['sekretaris','super_admin']))
  );

create policy document_folders_update on public.document_folders
  for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_any_role(array['sekretaris','super_admin']))
  )
  with check (estate_id = (select private.estate_id()));

create policy documents_select on public.documents
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and archived_at is null
    and (
      access_level = 'residents'
      or (access_level = 'board' and (select private.is_board()))
      or (
        access_level = 'restricted'
        and coalesce((select auth.jwt()) -> 'roles', '[]'::jsonb) ?| (access_roles::text[])
      )
    )
  );

create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (
      (select private.has_any_role(array['sekretaris','super_admin']))
      or (
        (select private.has_role('bendahara'))
        and exists (
          select 1 from public.document_folders df
          where df.id = folder_id
            and df.estate_id = estate_id
            and df.system_code = 'finance_reports'
        )
      )
    )
  );

create policy documents_update on public.documents
  for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (
      (select private.has_any_role(array['sekretaris','super_admin']))
      or (
        (select private.has_role('bendahara'))
        and exists (
          select 1 from public.document_folders df
          where df.id = folder_id
            and df.estate_id = estate_id
            and df.system_code = 'finance_reports'
        )
      )
    )
  )
  with check (estate_id = (select private.estate_id()));

create policy document_versions_select on public.document_versions
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and exists (
      select 1 from public.documents d
      where d.id = document_id
    )
  );

create policy document_versions_insert on public.document_versions
  for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_any_role(array['sekretaris','super_admin','bendahara']))
  );

-- Storage policy for documents repository files: {estate_id}/{document_id}/{uuid}.{ext}
create policy documents_repo_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1]::uuid = (select private.estate_id())
    and (storage.foldername(name))[2] <> 'cash-tx'
    and exists (
      select 1 from public.documents d
      where d.id::text = (storage.foldername(name))[2]
    )
  );

-- 3. Seed default system folders for existing estates
insert into public.document_folders (estate_id, name, system_code, default_access, sort_order)
select e.id, f.name, f.system_code, f.default_access::public.doc_access_level, f.sort_order
from public.estates e
cross join (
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

-- 4. RPCs
create or replace function public.add_document_version(
  p_document_id uuid,
  p_file_path text,
  p_mime text,
  p_size bigint
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_doc public.documents;
  v_folder_code text;
  v_next_version integer;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  select * into v_doc from public.documents where id = p_document_id for update;
  if v_doc.id is null or v_doc.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select system_code into v_folder_code from public.document_folders where id = v_doc.folder_id;

  if not (
    private.has_role_fresh('sekretaris')
    or private.has_role_fresh('super_admin')
    or (private.has_role_fresh('bendahara') and v_folder_code = 'finance_reports')
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  v_next_version := v_doc.current_version + 1;

  insert into public.document_versions (
    estate_id, document_id, version, file_path, mime_type, size_bytes, uploaded_by
  ) values (
    v_estate_id, v_doc.id, v_next_version, p_file_path, p_mime, p_size, v_uid
  );

  update public.documents
  set current_version = v_next_version,
      file_path = p_file_path,
      mime_type = p_mime,
      size_bytes = p_size,
      updated_at = now()
  where id = p_document_id;

  return v_next_version;
end;
$$;
revoke execute on function public.add_document_version(uuid, text, text, bigint) from public, anon;
grant execute on function public.add_document_version(uuid, text, text, bigint) to authenticated;

create or replace function public.preview_finance_period(p_period date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_period date;
  v_period_end date;
  v_is_closed boolean;
  v_pending_payments integer;
  v_pending_tx integer;
  v_accounts jsonb;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.has_any_role(array['bendahara','ketua_rw','super_admin']) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if p_period is null or extract(day from p_period) <> 1 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  v_period := p_period;
  v_period_end := (p_period + interval '1 month - 1 day')::date;

  select exists (
    select 1 from public.finance_periods fp
    where fp.estate_id = v_estate_id and fp.period = v_period
  ) into v_is_closed;

  select count(*)::int into v_pending_payments
  from public.payments p
  where p.estate_id = v_estate_id
    and p.status = 'pending'
    and coalesce(p.transfer_date, (p.created_at at time zone 'Asia/Jakarta')::date) between v_period and v_period_end;

  select count(*)::int into v_pending_tx
  from public.cash_transactions t
  where t.estate_id = v_estate_id
    and t.status = 'pending_approval'
    and t.trx_date between v_period and v_period_end;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.name), '[]'::jsonb)
  into v_accounts
  from (
    select
      a.id as cash_account_id,
      a.name,
      a.type,
      (
        a.opening_balance
        + coalesce(sum(case when t.trx_date < v_period and t.trx_date >= a.opening_date and t.status = 'posted' then
            case when t.direction = 'in' then t.amount else -t.amount end
          end), 0)
      )::bigint as opening_balance,
      coalesce(sum(t.amount) filter (where t.trx_date between v_period and v_period_end and t.status = 'posted' and t.direction = 'in'), 0)::bigint as total_in,
      coalesce(sum(t.amount) filter (where t.trx_date between v_period and v_period_end and t.status = 'posted' and t.direction = 'out'), 0)::bigint as total_out,
      (
        a.opening_balance
        + coalesce(sum(case when t.trx_date <= v_period_end and t.trx_date >= a.opening_date and t.status = 'posted' then
            case when t.direction = 'in' then t.amount else -t.amount end
          end), 0)
      )::bigint as closing_balance
    from public.cash_accounts a
    left join public.cash_transactions t on t.cash_account_id = a.id
    where a.estate_id = v_estate_id
      and a.is_active = true
    group by a.id
  ) sub;

  return jsonb_build_object(
    'period', v_period,
    'is_closed', v_is_closed,
    'pending_payments_count', coalesce(v_pending_payments, 0),
    'pending_cash_tx_count', coalesce(v_pending_tx, 0),
    'accounts', v_accounts
  );
end;
$$;
revoke execute on function public.preview_finance_period(date) from public, anon;
grant execute on function public.preview_finance_period(date) to authenticated;

create or replace function public.close_finance_period(
  p_period date,
  p_document_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_preview jsonb;
  v_id uuid;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  v_preview := public.preview_finance_period(p_period);

  if (v_preview ->> 'is_closed')::boolean then
    raise exception 'billing.period_closed' using errcode = 'P0001';
  end if;

  if ((v_preview ->> 'pending_payments_count')::int + (v_preview ->> 'pending_cash_tx_count')::int) > 0 then
    raise exception 'finance.period_has_pending' using errcode = 'P0001';
  end if;

  if p_document_id is not null and not exists (
    select 1 from public.documents d
    where d.id = p_document_id and d.estate_id = v_estate_id
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  insert into public.finance_periods (
    estate_id, period, closed_by, report_document_id, summary
  ) values (
    v_estate_id, p_period, v_uid, p_document_id, v_preview
  ) returning id into v_id;

  return v_id;
end;
$$;
revoke execute on function public.close_finance_period(date, uuid) from public, anon;
grant execute on function public.close_finance_period(date, uuid) to authenticated;

create or replace function public.get_finance_report_data(
  p_period date,
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_from date := coalesce(p_from, p_period);
  v_to date := coalesce(p_to, (p_period + interval '1 month - 1 day')::date);
  v_estate public.estates;
  v_treasurer_name text;
  v_rw_name text;
  v_preview jsonb;
  v_by_category jsonb;
  v_ledger jsonb;
  v_ipl_recap jsonb;
  v_arrears jsonb;
  v_levies jsonb;
  v_rt_scopes uuid[] := private.rt_scopes();
  v_full_access boolean := private.has_any_role(array['bendahara','ketua_rw','super_admin']);
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not (v_full_access or private.has_role('ketua_rt')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_estate from public.estates where id = v_estate_id;

  select p.full_name into v_treasurer_name
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.estate_id = v_estate_id and ur.role = 'bendahara' and ur.revoked_at is null
  limit 1;

  select p.full_name into v_rw_name
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.estate_id = v_estate_id and ur.role = 'ketua_rw' and ur.revoked_at is null
  limit 1;

  v_preview := public.preview_finance_period(p_period);

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.direction, sub.total desc), '[]'::jsonb)
  into v_by_category
  from (
    select
      t.direction,
      c.name as category_name,
      t.is_reclassification,
      sum(t.amount)::bigint as total
    from public.cash_transactions t
    join public.cash_categories c on c.id = t.category_id
    where t.estate_id = v_estate_id
      and t.status = 'posted'
      and t.trx_date between v_from and v_to
    group by t.direction, c.name, t.is_reclassification
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.trx_date asc, sub.id asc), '[]'::jsonb)
  into v_ledger
  from (
    select
      t.id,
      t.trx_date,
      a.name as account_name,
      c.name as category_name,
      t.direction,
      t.amount,
      t.description,
      t.is_reclassification
    from public.cash_transactions t
    join public.cash_accounts a on a.id = t.cash_account_id
    join public.cash_categories c on c.id = t.category_id
    where t.estate_id = v_estate_id
      and t.status = 'posted'
      and t.trx_date between v_from and v_to
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.rt_number, sub.block_code), '[]'::jsonb)
  into v_ipl_recap
  from (
    select
      r.number as rt_number,
      blk.code as block_code,
      count(v.unit_id)::int as billable_units,
      count(v.unit_id) filter (where v.status = 'paid')::int as paid_units,
      count(v.unit_id) filter (where v.status = 'pending')::int as pending_units,
      count(v.unit_id) filter (where v.status = 'unpaid')::int as unpaid_units,
      coalesce(sum(v.amount), 0)::bigint as billed_amount,
      coalesce(sum(v.amount) filter (where v.status = 'paid'), 0)::bigint as collected_amount,
      round(coalesce(count(v.unit_id) filter (where v.status = 'paid')::numeric * 100 / nullif(count(v.unit_id), 0), 0), 1) as compliance_percent
    from public.v_unit_ipl_status v
    join public.rts r on r.id = v.rt_id
    join public.blocks blk on blk.id = v.block_id
    where v.estate_id = v_estate_id
      and v.period = p_period
      and (v_full_access or v.rt_id = any(v_rt_scopes))
    group by r.number, blk.code
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.total_arrears desc, sub.unit_label), '[]'::jsonb)
  into v_arrears
  from (
    select
      u.label as unit_label,
      r.number as rt_number,
      count(b.id)::int as months_unpaid,
      sum(b.amount)::bigint as total_arrears
    from public.bills b
    join public.units u on u.id = b.unit_id
    join public.rts r on r.id = b.rt_id
    where b.estate_id = v_estate_id
      and b.status in ('unpaid', 'pending_verification')
      and (v_full_access or b.rt_id = any(v_rt_scopes))
    group by u.label, r.number
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.due_date desc), '[]'::jsonb)
  into v_levies
  from (
    select
      l.id,
      l.name,
      l.due_date,
      l.amount as amount_per_unit,
      count(b.id)::int as total_bills,
      count(b.id) filter (where b.status = 'paid')::int as paid_bills,
      coalesce(sum(b.amount) filter (where b.status = 'paid'), 0)::bigint as collected_amount
    from public.levies l
    left join public.bills b on b.levy_id = l.id and b.status <> 'cancelled'
    where l.estate_id = v_estate_id
      and l.status = 'published'
    group by l.id
  ) sub;

  return jsonb_build_object(
    'meta', jsonb_build_object(
      'estate_name', v_estate.name,
      'address', v_estate.address,
      'city', v_estate.city,
      'period', p_period,
      'from_date', v_from,
      'to_date', v_to,
      'treasurer_name', coalesce(v_treasurer_name, 'Bendahara KIR 2'),
      'rw_chair_name', coalesce(v_rw_name, 'Ketua RW KIR 2'),
      'is_closed', (v_preview ->> 'is_closed')::boolean
    ),
    'cash_flow', v_preview -> 'accounts',
    'by_category', v_by_category,
    'daily_ledger', v_ledger,
    'ipl_recap', v_ipl_recap,
    'arrears', v_arrears,
    'levies_recap', v_levies
  );
end;
$$;
revoke execute on function public.get_finance_report_data(date, date, date) from public, anon;
grant execute on function public.get_finance_report_data(date, date, date) to authenticated;
