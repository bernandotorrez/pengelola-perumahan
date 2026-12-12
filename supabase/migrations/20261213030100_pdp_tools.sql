-- Migration 20261213030100: UU PDP tools (T4.07) and device token registration (T2.03 web part)
-- docs/05-security.md §9, docs/04-database-schema.md §22, docs/07-api-backend.md §3-4

-- ---------------------------------------------------------------------------
-- 1. Data subject export: public.export_my_data()
--    Runs as the caller (auth.uid()). Explicit column lists only; never NIK/KK,
--    never other people's data, never poll ballots.
-- ---------------------------------------------------------------------------
create function public.export_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_estate uuid;
  v_units uuid[];
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'errors.forbidden' using errcode = '42501';
  end if;

  select estate_id into v_estate from public.profiles where id = v_uid;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  -- Units the user is currently linked to as resident or owner.
  select coalesce(array_agg(distinct x.unit_id), '{}')
  into v_units
  from (
    select r.unit_id from public.residents r where r.user_id = v_uid and r.is_active
    union
    select o.unit_id from public.unit_owners o
      where o.user_id = v_uid and (o.until is null or o.until >= current_date)
  ) x;

  v_result := jsonb_build_object(
    'format_version', 1,
    'generated_at', now(),
    'account', (
      select jsonb_build_object(
        'user_id', u.id,
        'email', u.email,
        'created_at', u.created_at,
        'last_sign_in_at', u.last_sign_in_at
      ) from auth.users u where u.id = v_uid
    ),
    'profile', (
      select jsonb_build_object(
        'full_name', p.full_name,
        'phone', p.phone,
        'avatar_path', p.avatar_path,
        'theme', p.theme,
        'text_scale', p.text_scale,
        'created_at', p.created_at,
        'anonymized_at', p.anonymized_at
      ) from public.profiles p where p.id = v_uid
    ),
    'consent_history', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'privacy_policy_version', p.privacy_consent_version,
        'accepted_at', p.privacy_consent_at
      )), '[]'::jsonb)
      from public.profiles p
      where p.id = v_uid and p.privacy_consent_at is not null
    ),
    'roles', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'role', ur.role, 'granted_at', ur.granted_at, 'revoked_at', ur.revoked_at
      ) order by ur.granted_at), '[]'::jsonb)
      from public.user_roles ur where ur.user_id = v_uid
    ),
    'residents', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id,
        'full_name', r.full_name,
        'nickname', r.nickname,
        'relationship', r.relationship,
        'gender', r.gender,
        'birth_date', r.birth_date,
        'phone', r.phone,
        'religion', r.religion,
        'occupation', r.occupation,
        'residency_status', r.residency_status,
        'nik_masked', r.nik_masked,
        'is_active', r.is_active,
        'joined_at', r.joined_at,
        'left_at', r.left_at,
        'unit_label', un.label,
        'household_status', h.status,
        'household_occupancy', h.occupancy,
        'kk_number_masked', h.kk_number_masked,
        'move_in_date', h.move_in_date,
        'move_out_date', h.move_out_date
      ) order by r.created_at), '[]'::jsonb)
      from public.residents r
      join public.households h on h.id = r.household_id
      join public.units un on un.id = r.unit_id
      where r.user_id = v_uid
    ),
    'unit_ownership', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'unit_label', un.label,
        'full_name', o.full_name,
        'phone', o.phone,
        'email', o.email,
        'is_primary', o.is_primary,
        'since', o.since,
        'until', o.until
      ) order by o.created_at), '[]'::jsonb)
      from public.unit_owners o join public.units un on un.id = o.unit_id
      where o.user_id = v_uid
    ),
    'bills', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id,
        'unit_label', un.label,
        'bill_type', b.bill_type,
        'period', b.period,
        'description', b.description,
        'amount_rupiah', b.amount,
        'due_date', b.due_date,
        'status', b.status,
        'paid_at', b.paid_at
      ) order by b.due_date desc, b.id), '[]'::jsonb)
      from public.bills b join public.units un on un.id = b.unit_id
      where b.estate_id = v_estate and (
        b.unit_id = any (v_units)
        or exists (
          select 1 from public.payment_allocations pa
          join public.payments pm on pm.id = pa.payment_id
          where pa.bill_id = b.id and pm.submitted_by = v_uid
        )
      )
    ),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', pm.id,
        'unit_label', un.label,
        'method', pm.method,
        'amount_rupiah', pm.amount,
        'transfer_date', pm.transfer_date,
        'sender_bank', pm.sender_bank,
        'status', pm.status,
        'reviewed_at', pm.reviewed_at,
        'rejection_reason', pm.rejection_reason,
        'note', pm.note,
        'proof_count', coalesce(array_length(pm.proof_paths, 1), 0),
        'created_at', pm.created_at,
        'allocations', (
          select coalesce(jsonb_agg(jsonb_build_object('bill_id', pa.bill_id, 'amount_rupiah', pa.amount)), '[]'::jsonb)
          from public.payment_allocations pa where pa.payment_id = pm.id
        )
      ) order by pm.created_at desc), '[]'::jsonb)
      from public.payments pm join public.units un on un.id = pm.unit_id
      where pm.submitted_by = v_uid
    ),
    'receipts', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'number', rc.number,
        'payment_id', rc.payment_id,
        'issued_at', rc.issued_at,
        'voided_at', rc.voided_at,
        'void_reason', rc.void_reason
      ) order by rc.issued_at desc), '[]'::jsonb)
      from public.receipts rc
      join public.payments pm on pm.id = rc.payment_id
      where pm.submitted_by = v_uid
    ),
    'notifications', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'category', n.category,
        'title', n.title,
        'body', n.body,
        'link', n.link,
        'priority', n.priority,
        'read_at', n.read_at,
        'created_at', n.created_at
      ) order by n.created_at desc), '[]'::jsonb)
      from public.notifications n where n.user_id = v_uid
    ),
    'notification_preferences', (
      select coalesce(jsonb_agg(jsonb_build_object('category', np.category, 'push_enabled', np.push_enabled)
        order by np.category), '[]'::jsonb)
      from public.notification_preferences np where np.user_id = v_uid
    ),
    'registered_devices', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'platform', d.platform, 'app_version', d.app_version,
        'registered_at', d.created_at, 'last_seen_at', d.last_seen_at, 'disabled_at', d.disabled_at
      ) order by d.created_at), '[]'::jsonb)
      from public.device_tokens d where d.user_id = v_uid
    ),
    'visitor_passes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'unit_label', un.label,
        'visitor_name', vp.visitor_name,
        'visitor_phone', vp.visitor_phone,
        'vehicle_plate', vp.vehicle_plate,
        'visitor_type', vp.visitor_type,
        'purpose', vp.purpose,
        'valid_from', vp.valid_from,
        'valid_until', vp.valid_until,
        'is_multi_entry', vp.is_multi_entry,
        'status', vp.status,
        'used_count', vp.used_count,
        'created_at', vp.created_at
      ) order by vp.created_at desc), '[]'::jsonb)
      from public.visitor_passes vp join public.units un on un.id = vp.unit_id
      where vp.host_id = v_uid
    ),
    'reports', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', rp.id,
        'category', rp.category,
        'title', rp.title,
        'description', rp.description,
        'location_text', rp.location_text,
        'visibility', rp.visibility,
        'status', rp.status,
        'resolution_note', rp.resolution_note,
        'rating', rp.rating,
        'rating_comment', rp.rating_comment,
        'created_at', rp.created_at,
        'resolved_at', rp.resolved_at
      ) order by rp.created_at desc), '[]'::jsonb)
      from public.reports rp where rp.reporter_id = v_uid
    ),
    -- Participation only: which poll the user voted in and when. Ballots are never linked to a voter.
    'poll_participation', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'poll_id', pv.poll_id,
        'poll_title', pl.title,
        'unit_label', un.label,
        'voted_on', pv.voted_on
      ) order by pv.voted_on desc), '[]'::jsonb)
      from public.poll_voters pv
      join public.polls pl on pl.id = pv.poll_id
      join public.units un on un.id = pv.unit_id
      where pv.voted_by = v_uid
    ),
    'panic_events', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', pe.id,
        'type', pe.type,
        'status', pe.status,
        'triggered_at', pe.triggered_at,
        'lat', pe.lat,
        'lng', pe.lng,
        'cancelled_at', pe.cancelled_at,
        'cancel_reason', pe.cancel_reason,
        'resolved_at', pe.resolved_at
      ) order by pe.triggered_at desc), '[]'::jsonb)
      from public.panic_events pe where pe.triggered_by = v_uid
    )
  );

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate, v_uid, 'account.export', 'profiles', v_uid, jsonb_build_object('format_version', 1));

  return v_result;
end;
$$;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Account anonymisation (D31). Service role only; the Edge Function
--    delete-my-account re-authenticates the user, calls this, then bans the auth user.
-- ---------------------------------------------------------------------------
create function public.anonymize_user_account(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate uuid;
  v_residents integer := 0;
  v_households integer := 0;
  v_tokens integer := 0;
  v_resident_ids uuid[];
  v_empty_households uuid[];
begin
  select estate_id into v_estate from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role = 'super_admin' and revoked_at is null
  ) and not exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.estate_id = v_estate and ur.role = 'super_admin' and ur.revoked_at is null
      and ur.user_id <> p_user_id and p.anonymized_at is null
  ) then
    raise exception 'roles.last_super_admin' using errcode = 'P0001';
  end if;

  update public.user_roles set revoked_at = now()
  where user_id = p_user_id and revoked_at is null;

  update public.profiles
  set full_name = 'Pengguna dihapus',
      phone = null,
      avatar_path = null,
      anonymized_at = coalesce(anonymized_at, now())
  where id = p_user_id;

  select coalesce(array_agg(id), '{}') into v_resident_ids
  from public.residents where user_id = p_user_id;

  update public.households set voting_delegate_resident_id = null
  where voting_delegate_resident_id = any (v_resident_ids);

  update public.residents
  set full_name = 'Pengguna dihapus', nickname = null, gender = null, birth_date = null,
      phone = null, religion = null, occupation = null, nik_masked = null,
      is_active = false, left_at = coalesce(left_at, current_date)
  where user_id = p_user_id;
  get diagnostics v_residents = row_count;

  delete from private.resident_identities where resident_id = any (v_resident_ids);

  -- A household left without any active member also loses its KK number.
  select coalesce(array_agg(h.id), '{}') into v_empty_households
  from public.households h
  where h.id in (select r.household_id from public.residents r where r.user_id = p_user_id)
    and h.status <> 'moved_out'
    and not exists (select 1 from public.residents o where o.household_id = h.id and o.is_active);
  v_households := cardinality(v_empty_households);

  update public.households
  set status = 'moved_out', move_out_date = coalesce(move_out_date, current_date), kk_number_masked = null
  where id = any (v_empty_households);
  delete from private.household_identities where household_id = any (v_empty_households);

  update public.unit_owners set phone = null, email = null where user_id = p_user_id;

  update public.visitor_passes
  set status = 'cancelled', cancelled_at = now()
  where host_id = p_user_id and status = 'active';

  delete from public.device_tokens where user_id = p_user_id;
  get diagnostics v_tokens = row_count;
  delete from public.notification_preferences where user_id = p_user_id;
  delete from public.notifications where user_id = p_user_id;
  delete from private.unit_claims where user_id = p_user_id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate, p_user_id, 'account.anonymize', 'profiles', p_user_id,
    jsonb_build_object('residents', v_residents, 'households_emptied', v_households));

  return jsonb_build_object('residents', v_residents, 'households_emptied', v_households, 'device_tokens', v_tokens);
end;
$$;

revoke all on function public.anonymize_user_account(uuid) from public, anon, authenticated;
grant execute on function public.anonymize_user_account(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Device token registration (T2.03 web part). The table has a unique token and a
--    self-only policy, so a token that moved to another account cannot be re-claimed by a
--    plain upsert; this RPC reassigns it safely.
-- ---------------------------------------------------------------------------
create function public.register_device_token(
  p_token text,
  p_platform public.device_platform,
  p_app_version text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_estate uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'errors.forbidden' using errcode = '42501';
  end if;
  if p_token is null or char_length(p_token) not between 20 and 4096 then
    raise exception 'push.invalid_token' using errcode = 'P0001';
  end if;

  select estate_id into v_estate from public.profiles where id = v_uid and anonymized_at is null;
  if not found then
    raise exception 'errors.forbidden' using errcode = '42501';
  end if;

  insert into public.device_tokens (user_id, estate_id, token, platform, app_version)
  values (v_uid, v_estate, p_token, p_platform, left(p_app_version, 40))
  on conflict (token) do update
    set user_id = excluded.user_id,
        estate_id = excluded.estate_id,
        platform = excluded.platform,
        app_version = excluded.app_version,
        last_seen_at = now(),
        disabled_at = null
  returning id into v_id;

  return v_id;
end;
$$;

create function public.unregister_device_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.device_tokens where token = p_token and user_id = auth.uid()
$$;

revoke all on function public.register_device_token(text, public.device_platform, text),
  public.unregister_device_token(text) from public, anon;
grant execute on function public.register_device_token(text, public.device_platform, text),
  public.unregister_device_token(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Retention jobs (docs/04 §22, docs/07 §4). Every job writes public.job_runs.
-- ---------------------------------------------------------------------------
create function private.anonymize_moved_out_residents(p_at timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff date := ((p_at at time zone 'Asia/Jakarta')::date - interval '12 months')::date;
  v_count integer;
  v_old_households uuid[];
begin
  -- Moved-out residents: drop contact data and NIK, keep birth year and the name used in financial history.
  with targets as (
    select r.id
    from public.residents r
    join public.households h on h.id = r.household_id
    where h.status = 'moved_out'
      and coalesce(r.left_at, h.move_out_date) < v_cutoff
      and (
        r.phone is not null or r.nik_masked is not null or r.religion is not null
        or r.occupation is not null or r.nickname is not null
        or r.birth_date <> date_trunc('year', r.birth_date)::date
        or exists (select 1 from private.resident_identities i where i.resident_id = r.id)
      )
    for update of r
  ), identities as (
    delete from private.resident_identities where resident_id in (select id from targets) returning 1
  ), updated as (
    update public.residents r
    set phone = null, nik_masked = null, religion = null, occupation = null, nickname = null,
        birth_date = case when r.birth_date is null then null else date_trunc('year', r.birth_date)::date end
    from targets t where t.id = r.id
    returning r.id
  )
  select count(*) into v_count from updated;

  select coalesce(array_agg(h.id), '{}') into v_old_households
  from public.households h
  where h.status = 'moved_out' and h.move_out_date < v_cutoff
    and (h.kk_number_masked is not null
      or exists (select 1 from private.household_identities i where i.household_id = h.id));
  delete from private.household_identities where household_id = any (v_old_households);
  update public.households set kk_number_masked = null
  where id = any (v_old_households) and kk_number_masked is not null;

  return v_count;
end;
$$;

create function private.scrub_old_panic_locations(p_at timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  -- Events are history and stay; exact coordinates are dropped after 3 years.
  update public.panic_events
  set lat = null, lng = null, accuracy_m = null
  where triggered_at < p_at - interval '3 years'
    and (lat is not null or lng is not null or accuracy_m is not null);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function private.run_data_retention(p_at timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_rows integer := 0;
begin
  insert into public.job_runs (job_name, status) values ('data_retention', 'running')
  returning id into v_run_id;

  v_rows := v_rows + private.anonymize_moved_out_residents(p_at);
  v_rows := v_rows + private.scrub_old_panic_locations(p_at);

  update public.job_runs set finished_at = now(), status = 'success', rows_affected = v_rows
  where id = v_run_id;
  return v_rows;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;

create function private.cleanup_notifications(p_at timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_rows integer;
  v_keys integer;
begin
  insert into public.job_runs (job_name, status) values ('cleanup_notifications', 'running')
  returning id into v_run_id;

  delete from public.notifications where created_at < p_at - interval '6 months';
  get diagnostics v_rows = row_count;
  delete from private.idempotency_keys where created_at < p_at - interval '24 hours';
  get diagnostics v_keys = row_count;

  update public.job_runs set finished_at = now(), status = 'success', rows_affected = v_rows + v_keys
  where id = v_run_id;
  return v_rows + v_keys;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;

revoke all on function private.anonymize_moved_out_residents(timestamptz),
  private.scrub_old_panic_locations(timestamptz),
  private.run_data_retention(timestamptz),
  private.cleanup_notifications(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('data_retention', '30 20 1 * *', 'select private.run_data_retention()');
    perform cron.schedule('cleanup_notifications', '0 21 * * 0', 'select private.cleanup_notifications()');
  end if;
end;
$$;
