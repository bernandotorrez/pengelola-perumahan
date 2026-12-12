create table public.asset_loans (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  asset_id uuid not null,
  unit_id uuid not null references public.units(id),
  borrower_id uuid not null references auth.users(id),
  quantity integer not null default 1 check (quantity >= 1),
  start_at timestamptz not null,
  end_at timestamptz not null,
  purpose text not null check (char_length(btrim(purpose)) between 1 and 500),
  event_id uuid,
  status public.loan_status not null default 'requested',
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  rejection_reason text,
  handover_at timestamptz,
  handover_by uuid references auth.users(id),
  handover_condition public.asset_condition,
  handover_photo_paths text[] not null default '{}',
  returned_at timestamptz,
  received_by uuid references auth.users(id),
  return_condition public.asset_condition,
  return_photo_paths text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  unique (estate_id, id),
  foreign key (estate_id, asset_id) references public.assets(estate_id, id),
  foreign key (estate_id, event_id) references public.events(estate_id, id)
);

create index asset_loans_asset_idx on public.asset_loans (asset_id);
create index asset_loans_asset_range_gist on public.asset_loans
  using gist (asset_id extensions.gist_uuid_ops, tstzrange(start_at, end_at, '[)'))
  where status in ('approved','borrowed','overdue');
create index asset_loans_estate_status_idx on public.asset_loans (estate_id, status, start_at);
create index asset_loans_borrower_idx on public.asset_loans (borrower_id, created_at desc);
create index asset_loans_unit_idx on public.asset_loans (unit_id);
create index asset_loans_event_idx on public.asset_loans (event_id) where event_id is not null;
create index asset_loans_open_end_idx on public.asset_loans (end_at) where status = 'borrowed';
alter table public.bills add constraint bills_asset_loan_fk
  foreign key (estate_id, asset_loan_id) references public.asset_loans(estate_id, id);
create unique index bills_asset_rental_loan_uidx on public.bills (asset_loan_id)
  where bill_type = 'asset_rental';

alter table public.asset_loans enable row level security;
alter table public.asset_loans force row level security;
revoke all on public.asset_loans from public, anon, authenticated;
grant select on public.asset_loans to authenticated;
create policy asset_loans_read on public.asset_loans for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (borrower_id = (select auth.uid()) or ((select private.is_board()) and (select private.aal2())))
  );

create trigger set_updated_at before update on public.asset_loans
  for each row execute function private.set_updated_at();
create trigger audit after insert or update on public.asset_loans
  for each row execute function private.audit_row();

create function private.can_manage_asset_loan(p_estate_id uuid, p_asset_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    p_estate_id = private.estate_id()
    and private.aal2()
    and (
      private.has_role_fresh('super_admin')
      or private.has_role_fresh('ketua_rw')
      or private.has_role_fresh('sekretaris')
      or exists (
        select 1 from public.assets a
        join public.profiles p on p.id = a.pic_user_id and p.estate_id = a.estate_id
        where a.estate_id = p_estate_id and a.id = p_asset_id
          and p.id = auth.uid() and p.anonymized_at is null
      )
    ),
    false
  )
$$;

create function private.available_asset_quantity(
  p_asset public.assets, p_start_at timestamptz, p_end_at timestamptz
)
returns integer
language sql stable security definer set search_path = ''
as $$
  select greatest(0, p_asset.total_quantity - coalesce(sum(l.quantity), 0))::integer
  from public.asset_loans l
  where l.estate_id = p_asset.estate_id and l.asset_id = p_asset.id
    and l.status in ('approved','borrowed','overdue')
    and tstzrange(l.start_at, l.end_at, '[)') && tstzrange(p_start_at, p_end_at, '[)')
$$;

create function private.check_asset_loan_capacity(
  p_asset public.assets, p_quantity integer, p_start_at timestamptz, p_end_at timestamptz
)
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_available integer;
begin
  if not p_asset.is_active or not p_asset.is_borrowable then
    raise exception 'asset.unavailable' using errcode = 'P0001', detail = '0';
  end if;
  if p_end_at - p_start_at > p_asset.max_days * interval '24 hours' then
    raise exception 'asset.max_days_exceeded' using errcode = 'P0001';
  end if;
  v_available := private.available_asset_quantity(p_asset, p_start_at, p_end_at);
  if p_quantity > v_available then
    raise exception 'asset.unavailable' using errcode = 'P0001', detail = v_available::text;
  end if;
end;
$$;

create function private.create_asset_rental_bill(p_loan public.asset_loans, p_asset public.assets)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_asset.rental_fee > 0 then
    insert into public.bills (
      estate_id, unit_id, bill_type, asset_loan_id, description, amount, due_date
    )
    select p_loan.estate_id, p_loan.unit_id, 'asset_rental', p_loan.id,
      'Sewa aset: ' || p_asset.name, p_asset.rental_fee, (p_loan.start_at at time zone e.timezone)::date
    from public.estates e where e.id = p_loan.estate_id;
  end if;
end;
$$;

create function private.notify_asset_loan(p_loan public.asset_loans, p_asset public.assets)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_title text;
  v_body text;
  v_managers uuid[];
  v_data jsonb := jsonb_build_object('loan_id', p_loan.id, 'status', p_loan.status);
begin
  case p_loan.status
    when 'approved' then
      v_title := 'Peminjaman disetujui';
      v_body := 'Pengajuan untuk ' || p_asset.name || ' disetujui.';
    when 'rejected' then
      v_title := 'Peminjaman ditolak';
      v_body := 'Pengajuan untuk ' || p_asset.name || ' ditolak. Buka pinjaman untuk melihat alasannya.';
    when 'overdue' then
      v_title := 'Pengembalian aset terlambat';
      v_body := 'Batas pengembalian ' || p_asset.name || ' telah lewat.';
    else return;
  end case;

  perform private.notify_users(p_loan.estate_id, array[p_loan.borrower_id], 'loan',
    v_title, v_body, '/aset/pinjaman', v_data);

  if p_loan.status = 'overdue' then
    select array_agg(distinct ur.user_id) into v_managers
    from public.user_roles ur
    where ur.estate_id = p_loan.estate_id and ur.revoked_at is null
      and ur.role in ('sekretaris', 'ketua_rw', 'super_admin') and ur.user_id <> p_loan.borrower_id;
    perform private.notify_users(p_loan.estate_id, v_managers, 'loan',
      v_title, v_body, '/admin/aset', v_data);
    if p_asset.pic_user_id is not null and p_asset.pic_user_id <> p_loan.borrower_id
      and not (p_asset.pic_user_id = any(coalesce(v_managers, '{}'::uuid[])))
    then
      perform private.notify_users(p_loan.estate_id, array[p_asset.pic_user_id], 'loan',
        v_title, v_body, '/aset/pinjaman', v_data);
    end if;
  end if;
end;
$$;

create function public.request_asset_loan(
  p_asset_id uuid,
  p_quantity integer,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_purpose text,
  p_event_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_user_id uuid := auth.uid();
  v_unit_id uuid;
  v_asset public.assets;
  v_loan public.asset_loans;
begin
  select h.unit_id into v_unit_id
  from public.residents r
  join public.households h on h.id = r.household_id and h.estate_id = r.estate_id
  where r.user_id = v_user_id and r.estate_id = v_estate_id and r.is_active and h.status = 'verified';

  if v_unit_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 or p_start_at is null or p_end_at is null
    or not isfinite(p_start_at) or not isfinite(p_end_at)
    or p_start_at < now() or p_end_at <= p_start_at
    or coalesce(char_length(btrim(p_purpose)), 0) not between 1 and 500
  then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if p_event_id is not null and not exists (
    select 1 from public.events e
    where e.estate_id = v_estate_id and e.id = p_event_id
      and e.kind = 'community_activity' and e.status = 'scheduled' and e.end_at >= now()
      and private.in_audience(e.audience_type, e.audience_rt_ids, '{}'::uuid[], e.audience_roles)
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select * into v_asset from public.assets a
    where a.estate_id = v_estate_id and a.id = p_asset_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  perform private.check_asset_loan_capacity(v_asset, p_quantity, p_start_at, p_end_at);

  insert into public.asset_loans (
    estate_id, asset_id, unit_id, borrower_id, quantity, start_at, end_at, purpose, event_id, status, decided_at
  )
  values (v_estate_id, v_asset.id, v_unit_id, v_user_id, p_quantity, p_start_at, p_end_at,
    btrim(p_purpose), p_event_id,
    case when v_asset.requires_approval then 'requested'::public.loan_status else 'approved'::public.loan_status end,
    case when not v_asset.requires_approval then now() end)
  returning * into v_loan;
  if v_loan.status = 'approved' then
    perform private.create_asset_rental_bill(v_loan, v_asset);
    perform private.notify_asset_loan(v_loan, v_asset);
  end if;
  return v_loan.id;
end;
$$;

create function public.get_asset_availability(p_asset_id uuid, p_from timestamptz, p_to timestamptz)
returns table (start_at timestamptz, end_at timestamptz, quantity_used integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_to <= p_from then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.assets a where a.estate_id = v_estate_id and a.id = p_asset_id and a.is_active
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  return query
    select l.start_at, l.end_at, l.quantity
    from public.asset_loans l
    where l.estate_id = v_estate_id and l.asset_id = p_asset_id
      and l.status in ('approved','borrowed','overdue')
      and tstzrange(l.start_at, l.end_at, '[)') && tstzrange(p_from, p_to, '[)')
    order by l.start_at, l.end_at;
end;
$$;

create function public.list_assigned_asset_loans()
returns setof public.asset_loans
language sql stable security definer set search_path = ''
as $$
  select l.*
  from public.asset_loans l
  join public.assets a on a.estate_id = l.estate_id and a.id = l.asset_id
  where l.estate_id = private.estate_id() and a.pic_user_id = auth.uid()
    and private.can_manage_asset_loan(l.estate_id, a.id)
  order by l.start_at desc
$$;

create function public.decide_asset_loan(p_loan_id uuid, p_decision text, p_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_asset public.assets;
  v_loan public.asset_loans;
begin
  if p_decision is null or p_decision not in ('approve', 'reject')
    or (p_decision = 'reject' and coalesce(char_length(btrim(p_reason)), 0) not between 1 and 500)
  then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select a.* into v_asset
  from public.asset_loans l
  join public.assets a on a.estate_id = l.estate_id and a.id = l.asset_id
  where l.estate_id = v_estate_id and l.id = p_loan_id for update of a;

  if not found or not private.can_manage_asset_loan(v_estate_id, v_asset.id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_loan from public.asset_loans l
    where l.estate_id = v_estate_id and l.id = p_loan_id for update;
  if v_loan.status <> 'requested' or (p_decision = 'approve' and v_loan.end_at <= now()) then
    raise exception 'asset.invalid_loan_status' using errcode = 'P0001';
  end if;
  if p_decision = 'approve' then
    perform private.check_asset_loan_capacity(v_asset, v_loan.quantity, v_loan.start_at, v_loan.end_at);
  end if;

  update public.asset_loans l
    set status = case when p_decision = 'approve' then 'approved'::public.loan_status else 'rejected'::public.loan_status end,
        decided_by = auth.uid(), decided_at = now(),
        rejection_reason = case when p_decision = 'reject' then btrim(p_reason) end
    where l.estate_id = v_estate_id and l.id = p_loan_id returning * into v_loan;
  if v_loan.status = 'approved' then
    perform private.create_asset_rental_bill(v_loan, v_asset);
  end if;
  perform private.notify_asset_loan(v_loan, v_asset);
end;
$$;

create function private.record_asset_loan_condition(
  p_loan_id uuid, p_condition public.asset_condition, p_photo_paths text[], p_note text, p_is_return boolean
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_loan public.asset_loans;
begin
  select * into v_loan from public.asset_loans l
    where l.estate_id = v_estate_id and l.id = p_loan_id for update;
  if not found or not private.can_manage_asset_loan(v_estate_id, v_loan.asset_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if (p_is_return and v_loan.status not in ('borrowed', 'overdue'))
    or (not p_is_return and (v_loan.status <> 'approved' or v_loan.end_at <= now()))
  then
    raise exception 'asset.invalid_loan_status' using errcode = 'P0001';
  end if;
  if p_condition is null or coalesce(cardinality(p_photo_paths), 0) < 1
    or coalesce(char_length(btrim(p_note)), 0) > 500
    or not private.asset_photos_valid(v_estate_id || '/asset-loans/' || p_loan_id || '/', p_photo_paths)
  then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if p_is_return then
    update public.asset_loans l set status = 'returned', returned_at = now(),
      received_by = auth.uid(), return_condition = p_condition, return_photo_paths = p_photo_paths,
      notes = nullif(concat_ws(E'\n', l.notes, nullif(btrim(p_note), '')), '')
    where l.estate_id = v_estate_id and l.id = p_loan_id;
  else
    update public.asset_loans l set status = 'borrowed', handover_at = now(),
      handover_by = auth.uid(), handover_condition = p_condition, handover_photo_paths = p_photo_paths,
      notes = nullif(btrim(p_note), '')
    where l.estate_id = v_estate_id and l.id = p_loan_id;
  end if;
end;
$$;

create function public.handover_asset(
  p_loan_id uuid, p_condition public.asset_condition, p_photo_paths text[], p_note text default null
)
returns void
language sql security definer set search_path = ''
as $$
  select private.record_asset_loan_condition(p_loan_id, p_condition, p_photo_paths, p_note, false)
$$;

create function public.return_asset(
  p_loan_id uuid, p_condition public.asset_condition, p_photo_paths text[], p_note text default null
)
returns void
language sql security definer set search_path = ''
as $$
  select private.record_asset_loan_condition(p_loan_id, p_condition, p_photo_paths, p_note, true)
$$;

create function public.cancel_asset_loan(p_loan_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_loan public.asset_loans;
begin
  select * into v_loan from public.asset_loans l
  where l.estate_id = v_estate_id and l.id = p_loan_id and l.borrower_id = auth.uid() for update;
  if not found then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_loan.status <> 'requested' and (v_loan.status <> 'approved' or v_loan.start_at <= now()) then
    raise exception 'asset.invalid_loan_status' using errcode = 'P0001';
  end if;

  update public.asset_loans l set status = 'cancelled' where l.estate_id = v_estate_id and l.id = p_loan_id;
  update public.bills b set status = 'cancelled', cancelled_reason = 'Peminjaman aset dibatalkan'
    where b.estate_id = v_estate_id and b.asset_loan_id = p_loan_id
      and b.bill_type = 'asset_rental' and b.status in ('unpaid', 'waiver_pending');
end;
$$;

create function private.mark_asset_loans_overdue()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_loan public.asset_loans;
  v_asset public.assets;
  v_count integer := 0;
begin
  for v_loan in
    update public.asset_loans l set status = 'overdue'
    where l.status = 'borrowed' and l.end_at < now() returning *
  loop
    select * into v_asset from public.assets a where a.estate_id = v_loan.estate_id and a.id = v_loan.asset_id;
    perform private.notify_asset_loan(v_loan, v_asset);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create function private.asset_loan_photo_access(p_name text, p_write boolean)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.asset_loans l
    where l.estate_id = private.estate_id() and l.id::text = (storage.foldername(p_name))[3]
      and (
        private.can_manage_asset_loan(l.estate_id, l.asset_id)
        or (not p_write and (l.borrower_id = auth.uid() or (private.is_board() and private.aal2()))
          and (p_name = any(l.handover_photo_paths) or p_name = any(l.return_photo_paths)))
      )
  )
$$;
create policy asset_loan_media_read on storage.objects for select to authenticated
  using (
    bucket_id = 'media' and (storage.foldername(name))[2] = 'asset-loans'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and private.asset_loan_photo_access(name, false)
  );
create policy asset_loan_media_create on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media' and (storage.foldername(name))[1] = (select private.estate_id())::text
    and name ~ '^[0-9a-f-]{36}/asset-loans/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and private.asset_loan_photo_access(name, true)
  );
create function private.asset_loan_photo_unattached(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.asset_loans l
    where l.estate_id = private.estate_id()
      and l.id::text = (storage.foldername(p_name))[3]
      and private.can_manage_asset_loan(l.estate_id, l.asset_id)
      and not (p_name = any(l.handover_photo_paths) or p_name = any(l.return_photo_paths))
  )
$$;
create policy asset_loan_media_cleanup on storage.objects for delete to authenticated
  using (
    bucket_id = 'media' and (storage.foldername(name))[2] = 'asset-loans'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and private.asset_loan_photo_unattached(name)
  );

revoke all on function private.can_manage_asset_loan(uuid, uuid),
  private.available_asset_quantity(public.assets, timestamptz, timestamptz),
  private.check_asset_loan_capacity(public.assets, integer, timestamptz, timestamptz),
  private.create_asset_rental_bill(public.asset_loans, public.assets),
  private.notify_asset_loan(public.asset_loans, public.assets),
  private.record_asset_loan_condition(uuid, public.asset_condition, text[], text, boolean),
  private.mark_asset_loans_overdue(),
  private.asset_loan_photo_access(text, boolean), private.asset_loan_photo_unattached(text)
  from public, anon, authenticated;
grant execute on function private.asset_loan_photo_access(text, boolean),
  private.asset_loan_photo_unattached(text) to authenticated;

revoke all on function public.request_asset_loan(uuid, integer, timestamptz, timestamptz, text, uuid),
  public.get_asset_availability(uuid, timestamptz, timestamptz), public.list_assigned_asset_loans(),
  public.decide_asset_loan(uuid, text, text), public.cancel_asset_loan(uuid),
  public.handover_asset(uuid, public.asset_condition, text[], text),
  public.return_asset(uuid, public.asset_condition, text[], text)
  from public, anon, authenticated;
grant execute on function public.request_asset_loan(uuid, integer, timestamptz, timestamptz, text, uuid),
  public.get_asset_availability(uuid, timestamptz, timestamptz), public.list_assigned_asset_loans(),
  public.decide_asset_loan(uuid, text, text), public.cancel_asset_loan(uuid),
  public.handover_asset(uuid, public.asset_condition, text[], text),
  public.return_asset(uuid, public.asset_condition, text[], text)
  to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('asset_loans_overdue', '*/15 * * * *', 'select private.mark_asset_loans_overdue()');
  end if;
end;
$$;
