-- Migration 20270102010100: custom roles and "any of" approvers in the approval matrix, and role display names (D53).
-- 1. A matrix level can name several approvers (any of them may approve) and each may be a system role or a custom
--    role of the estate ("Wakil Ketua"). 2. An estate can rename its system roles for display ("Ketua RW" ->
--    "Ketua Paguyuban"). Enforcement still rests on the system roles: custom roles resolve to the roles of their
--    bundle, and renaming only changes what people read.

-- ---- display names ---------------------------------------------------------------------------------------------
alter table public.estate_settings add column role_labels jsonb not null default '{}'::jsonb
  check (jsonb_typeof(role_labels) = 'object');

create or replace function private.role_display(p_estate_id uuid, p_role public.app_role)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    nullif(btrim((select s.role_labels ->> p_role::text from public.estate_settings s where s.estate_id = p_estate_id)), ''),
    case p_role
      when 'super_admin' then 'Admin Sistem'
      when 'ketua_rw' then 'Ketua RW'
      when 'ketua_rt' then 'Ketua RT'
      when 'bendahara' then 'Bendahara'
      when 'sekretaris' then 'Sekretaris'
      when 'koordinator_security' then 'Koordinator Security'
      when 'security' then 'Security'
    end
  )
$$;

create or replace function public.get_role_labels()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_out jsonb := '{}'::jsonb;
  v_role public.app_role;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  for v_role in select unnest(enum_range(null::public.app_role)) loop
    v_out := v_out || jsonb_build_object(v_role::text, private.role_display(v_estate_id, v_role));
  end loop;
  return v_out;
end;
$$;
revoke execute on function public.get_role_labels() from public, anon;
grant execute on function public.get_role_labels() to authenticated;

-- p_labels: {"ketua_rw": "Ketua Paguyuban", ...}. An empty value removes the override of that role.
create or replace function public.set_role_labels(p_labels jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.approval_guard_admin();
  v_current jsonb;
  v_next jsonb;
  v_key text;
  v_value text;
begin
  if p_labels is null or jsonb_typeof(p_labels) <> 'object' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  select coalesce(s.role_labels, '{}'::jsonb) into v_current from public.estate_settings s where s.estate_id = v_estate_id for update;
  v_next := v_current;
  for v_key, v_value in select key, value from jsonb_each_text(p_labels) loop
    if v_key not in (select unnest(enum_range(null::public.app_role))::text) then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    v_value := btrim(coalesce(v_value, ''));
    if v_value = '' then
      v_next := v_next - v_key;
    elsif char_length(v_value) < 2 or char_length(v_value) > 40 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    else
      v_next := v_next || jsonb_build_object(v_key, v_value);
    end if;
  end loop;
  update public.estate_settings set role_labels = v_next, updated_at = now() where estate_id = v_estate_id;

  -- Two roles may not read the same, and a name may not collide with a custom role of the estate.
  if (
    select count(*) <> count(distinct lower(private.role_display(v_estate_id, r)))
    from unnest(enum_range(null::public.app_role)) r
  ) or exists (
    select 1 from public.estate_roles er
    where er.estate_id = v_estate_id
      and lower(er.name) in (select lower(private.role_display(v_estate_id, r)) from unnest(enum_range(null::public.app_role)) r)
  ) then
    raise exception 'approval.label_taken' using errcode = 'P0001';
  end if;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (v_estate_id, auth.uid(), 'rpc:set_role_labels', 'estate_settings', v_estate_id,
          jsonb_build_object('role_labels', v_current), jsonb_build_object('role_labels', v_next));
end;
$$;
revoke execute on function public.set_role_labels(jsonb) from public, anon;
grant execute on function public.set_role_labels(jsonb) to authenticated;

-- ---- rules and steps can name a custom role -------------------------------------------------------------------
alter table public.approval_rules add column approver_estate_role_id uuid;
alter table public.approval_rules
  add constraint approval_rules_estate_role_fk
  foreign key (approver_estate_role_id, estate_id) references public.estate_roles (id, estate_id) on delete restrict;
do $$
declare
  v_name text;
begin
  for v_name in
    select conname from pg_constraint
    where conrelid = 'public.approval_rules'::regclass
      and (contype = 'u' or (contype = 'c' and pg_get_constraintdef(oid) like '%approver_role IS NULL%'))
  loop
    execute format('alter table public.approval_rules drop constraint %I', v_name);
  end loop;
end $$;
alter table public.approval_rules add constraint approval_rules_approver_check check (
  (level = 0 and approver_role is null and approver_estate_role_id is null)
  or (level > 0 and num_nonnulls(approver_role, approver_estate_role_id) = 1)
);
create unique index approval_rules_role_idx on public.approval_rules (estate_id, subject, amount_from, level, approver_role)
  where approver_role is not null;
create unique index approval_rules_custom_idx on public.approval_rules (estate_id, subject, amount_from, level, approver_estate_role_id)
  where approver_estate_role_id is not null;
create unique index approval_rules_none_idx on public.approval_rules (estate_id, subject, amount_from) where level = 0;

alter table public.approval_steps add column approver_estate_role_id uuid;
alter table public.approval_steps alter column approver_role drop not null;
alter table public.approval_steps add constraint approval_steps_approver_check
  check (num_nonnulls(approver_role, approver_estate_role_id) = 1);

-- ---- helpers --------------------------------------------------------------------------------------------------
drop function private.approval_next_level(uuid, text, bigint, smallint, uuid, text, uuid);
drop function private.approval_log(uuid, text, text, uuid, smallint, public.app_role, text, text);
drop function private.approval_chain(uuid, text, bigint);
drop function private.approval_effective_rules(uuid, text);

create or replace function private.approval_effective_rules(p_estate_id uuid, p_subject text)
returns table (amount_from bigint, amount_to bigint, level smallint, approver_role public.app_role, approver_estate_role_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select r.amount_from, r.amount_to, r.level, r.approver_role, r.approver_estate_role_id
  from public.approval_rules r
  where r.estate_id = p_estate_id and r.subject = p_subject
  union all
  select d.amount_from, d.amount_to, d.level, d.approver_role, null::uuid
  from private.approval_default_rules(p_estate_id, p_subject) d
  where not exists (select 1 from public.approval_rules r2 where r2.estate_id = p_estate_id and r2.subject = p_subject)
$$;

-- One row per approver; a level with several rows can be approved by any of them.
create or replace function private.approval_chain(p_estate_id uuid, p_subject text, p_amount bigint)
returns table (level smallint, approver_role public.app_role, approver_estate_role_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select e.level, e.approver_role, e.approver_estate_role_id
  from private.approval_effective_rules(p_estate_id, p_subject) e
  where e.level > 0
    and p_amount >= e.amount_from
    and (e.amount_to is null or p_amount <= e.amount_to)
  order by e.level
$$;

create or replace function private.approval_needs(p_estate_id uuid, p_subject text, p_amount bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from private.approval_chain(p_estate_id, p_subject, p_amount) c where c.level = 1) $$;

-- Does the caller hold this approver (a system role, or an assignment of the custom role)?
create or replace function private.holds_approver(p_estate_id uuid, p_role public.app_role, p_estate_role_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_estate_role_id is not null then exists (
      select 1 from public.estate_role_assignments a
      where a.estate_id = p_estate_id and a.estate_role_id = p_estate_role_id and a.user_id = auth.uid()
    )
    else private.has_role_fresh(p_role)
  end
$$;

-- What the caller may decide next. Raises when the caller may not (no approver of the level, the requester, or
-- someone who already approved an earlier level). A Super Admin stands in for any approver, never for themself.
create or replace function private.approval_next_level(
  p_estate_id uuid,
  p_subject text,
  p_amount bigint,
  p_level_done smallint,
  p_requester uuid,
  p_ref_table text,
  p_ref_id uuid,
  out o_level smallint,
  out o_role public.app_role,
  out o_estate_role_id uuid,
  out o_label text,
  out o_is_final boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_max smallint;
  v_found boolean := false;
  v_ref record;
begin
  o_level := p_level_done + 1;
  select max(c.level) into v_max from private.approval_chain(p_estate_id, p_subject, p_amount) c;
  if v_max is null or o_level > v_max then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  o_is_final := o_level = v_max;

  for v_ref in
    select c.approver_role, c.approver_estate_role_id
    from private.approval_chain(p_estate_id, p_subject, p_amount) c
    where c.level = o_level
    -- A custom role is matched first: its holders also carry the system roles of its bundle, and a Wakil Ketua
    -- should be recorded as the Wakil, not as the Ketua.
    order by (c.approver_estate_role_id is null)
  loop
    if private.holds_approver(p_estate_id, v_ref.approver_role, v_ref.approver_estate_role_id) then
      o_role := v_ref.approver_role;
      o_estate_role_id := v_ref.approver_estate_role_id;
      v_found := true;
      exit;
    end if;
  end loop;
  if not v_found and private.has_role_fresh('super_admin') then
    o_role := 'super_admin';
    o_estate_role_id := null;
    v_found := true;
  end if;
  if not v_found then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;
  o_label := case
    when o_estate_role_id is not null then (select er.name from public.estate_roles er where er.id = o_estate_role_id)
    else private.role_display(p_estate_id, o_role)
  end;

  if p_requester is not null and p_requester = v_uid then
    raise exception 'billing.self_review_forbidden' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.approval_steps s
    where s.ref_table = p_ref_table and s.ref_id = p_ref_id and s.decided_by = v_uid and s.decision = 'approved'
  ) then
    raise exception 'approval.same_person' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function private.approval_log(
  p_estate_id uuid, p_subject text, p_ref_table text, p_ref_id uuid,
  p_level smallint, p_role public.app_role, p_estate_role_id uuid, p_decision text, p_reason text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.approval_steps (estate_id, subject, ref_table, ref_id, level, approver_role, approver_estate_role_id, decided_by, decision, reason)
  values (p_estate_id, p_subject, p_ref_table, p_ref_id, p_level, p_role, p_estate_role_id, auth.uid(), p_decision, nullif(trim(coalesce(p_reason, '')), ''))
$$;

-- Tells everyone who can decide a level (any approver of it, and the Super Admins who can stand in).
create or replace function private.approval_notify_level(
  p_estate_id uuid, p_subject text, p_amount bigint, p_level smallint,
  p_title text, p_body text, p_link text, p_data jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uids uuid[];
begin
  select coalesce(array_agg(distinct u.user_id), '{}'::uuid[]) into v_uids
  from (
    select ur.user_id
    from private.approval_chain(p_estate_id, p_subject, p_amount) c
    join public.user_roles ur on ur.estate_id = p_estate_id and ur.role = c.approver_role and ur.revoked_at is null
    where c.level = p_level and c.approver_role is not null
    union
    select a.user_id
    from private.approval_chain(p_estate_id, p_subject, p_amount) c
    join public.estate_role_assignments a on a.estate_id = p_estate_id and a.estate_role_id = c.approver_estate_role_id
    where c.level = p_level and c.approver_estate_role_id is not null
    union
    select ur.user_id from public.user_roles ur
    where ur.estate_id = p_estate_id and ur.role = 'super_admin' and ur.revoked_at is null
  ) u
  where u.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
  perform private.notify_users(p_estate_id, v_uids, 'approval', p_title, p_body, p_link, p_data, 'normal', true);
end;
$$;

-- ---- the matrix RPCs, now with several approvers per level and custom roles ---------------------------------
drop function public.get_approval_matrix();
create function public.get_approval_matrix()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_subject text;
  v_result jsonb := '{}'::jsonb;
  v_ranges jsonb;
begin
  if v_estate_id is null or not private.is_board() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  foreach v_subject in array array['cash_expense', 'bill_waiver', 'receipt_void', 'levy_publish', 'asset_loan'] loop
    select coalesce(jsonb_agg(jsonb_build_object('amount_from', x.f, 'amount_to', x.t, 'levels', x.lv) order by x.f), '[]'::jsonb)
    into v_ranges
    from (
      select r.f, r.t,
             coalesce((
               select jsonb_agg(l.refs order by l.lvl)
               from (
                 select e.level as lvl,
                        jsonb_agg(jsonb_build_object(
                          'ref', coalesce(e.approver_role::text, 'custom:' || e.approver_estate_role_id::text),
                          'kind', case when e.approver_role is not null then 'role' else 'custom' end,
                          'name', case when e.approver_role is not null then private.role_display(v_estate_id, e.approver_role)
                                       else (select er.name from public.estate_roles er where er.id = e.approver_estate_role_id) end
                        ) order by (e.approver_role is null), coalesce(e.approver_role::text, e.approver_estate_role_id::text)) as refs
                 from private.approval_effective_rules(v_estate_id, v_subject) e
                 where e.amount_from = r.f and e.level > 0
                 group by e.level
               ) l
             ), '[]'::jsonb) as lv
      from (select distinct e0.amount_from as f, e0.amount_to as t from private.approval_effective_rules(v_estate_id, v_subject) e0) r
    ) x;
    v_result := v_result || jsonb_build_object(
      v_subject,
      jsonb_build_object(
        'is_default', not exists (select 1 from public.approval_rules r where r.estate_id = v_estate_id and r.subject = v_subject),
        'ranges', v_ranges
      )
    );
  end loop;
  return v_result;
end;
$$;
revoke execute on function public.get_approval_matrix() from public, anon;
grant execute on function public.get_approval_matrix() to authenticated;

-- levels: up to two entries; an entry is one approver or an array of approvers (any of them may approve).
-- An approver is a system role ("ketua_rw") or a custom role of the estate ("custom:<id>").
create or replace function public.set_approval_rules(p_subject text, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.approval_guard_admin();
  v_allowed constant text[] := array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin'];
  v_row jsonb;
  v_prev_to bigint := -1;
  v_n integer;
  v_i integer := 0;
  v_from bigint;
  v_to bigint;
  v_levels jsonb;
  v_level jsonb;
  v_refs jsonb;
  v_ref text;
  v_seen text[];
  v_lv integer;
  v_cid uuid;
  v_bundle_ok text[];
begin
  if p_subject is null or p_subject not in ('cash_expense', 'bill_waiver', 'receipt_void', 'levy_publish', 'asset_loan')
     or p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  v_n := jsonb_array_length(p_rows);
  -- A custom role can approve only if its bundle holds a role that can open the screens involved.
  v_bundle_ok := case when p_subject = 'asset_loan' then array['ketua_rw', 'sekretaris'] else array['ketua_rw', 'sekretaris', 'bendahara'] end;

  for v_row in select value from jsonb_array_elements(p_rows) order by (value ->> 'amount_from')::bigint loop
    v_i := v_i + 1;
    v_from := (v_row ->> 'amount_from')::bigint;
    v_to := nullif(v_row ->> 'amount_to', '')::bigint;
    v_levels := coalesce(v_row -> 'levels', '[]'::jsonb);
    if jsonb_typeof(v_levels) <> 'array' then
      raise exception 'approval.invalid_ranges' using errcode = 'P0001';
    end if;
    if v_from is distinct from v_prev_to + 1 or (v_to is not null and v_to < v_from) or (v_to is null and v_i < v_n) or (v_to is not null and v_i = v_n) then
      raise exception 'approval.invalid_ranges' using errcode = 'P0001';
    end if;
    if jsonb_array_length(v_levels) > 2 then
      raise exception 'approval.invalid_ranges' using errcode = 'P0001';
    end if;
    v_seen := '{}';
    for v_level in select value from jsonb_array_elements(v_levels) loop
      v_refs := case when jsonb_typeof(v_level) = 'array' then v_level else jsonb_build_array(v_level) end;
      if jsonb_array_length(v_refs) = 0 then
        raise exception 'approval.invalid_ranges' using errcode = 'P0001';
      end if;
      for v_ref in select jsonb_array_elements_text(v_refs) loop
        if v_ref = any (v_seen) then
          raise exception 'approval.invalid_ranges' using errcode = 'P0001';
        end if;
        v_seen := v_seen || v_ref;
        if v_ref like 'custom:%' then
          begin
            v_cid := substr(v_ref, 8)::uuid;
          exception when others then
            raise exception 'approval.invalid_role' using errcode = 'P0001';
          end;
          if not exists (
            select 1 from public.estate_roles er
            where er.id = v_cid and er.estate_id = v_estate_id
              and er.base_roles::text[] && v_bundle_ok
          ) then
            raise exception 'approval.invalid_role' using errcode = 'P0001';
          end if;
          if not exists (select 1 from public.estate_role_assignments a where a.estate_id = v_estate_id and a.estate_role_id = v_cid) then
            raise exception 'approval.role_unfilled' using errcode = 'P0001';
          end if;
        else
          -- Loans are decided on the asset loan screen, which the treasurer cannot open.
          if not (v_ref = any (v_allowed)) or (p_subject = 'asset_loan' and v_ref = 'bendahara') then
            raise exception 'approval.invalid_role' using errcode = 'P0001';
          end if;
          if v_ref <> 'super_admin' and not exists (
            select 1 from public.user_roles ur
            where ur.estate_id = v_estate_id and ur.role = v_ref::public.app_role and ur.revoked_at is null
          ) then
            raise exception 'approval.role_unfilled' using errcode = 'P0001';
          end if;
        end if;
      end loop;
    end loop;
    v_prev_to := coalesce(v_to, v_from);
  end loop;

  delete from public.approval_rules where estate_id = v_estate_id and subject = p_subject;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_from := (v_row ->> 'amount_from')::bigint;
    v_to := nullif(v_row ->> 'amount_to', '')::bigint;
    v_levels := coalesce(v_row -> 'levels', '[]'::jsonb);
    if jsonb_array_length(v_levels) = 0 then
      insert into public.approval_rules (estate_id, subject, amount_from, amount_to, level, approver_role, approver_estate_role_id)
      values (v_estate_id, p_subject, v_from, v_to, 0, null, null);
    else
      for v_lv in 0..jsonb_array_length(v_levels) - 1 loop
        v_level := v_levels -> v_lv;
        v_refs := case when jsonb_typeof(v_level) = 'array' then v_level else jsonb_build_array(v_level) end;
        for v_ref in select jsonb_array_elements_text(v_refs) loop
          if v_ref like 'custom:%' then
            insert into public.approval_rules (estate_id, subject, amount_from, amount_to, level, approver_role, approver_estate_role_id)
            values (v_estate_id, p_subject, v_from, v_to, v_lv + 1, null, substr(v_ref, 8)::uuid);
          else
            insert into public.approval_rules (estate_id, subject, amount_from, amount_to, level, approver_role, approver_estate_role_id)
            values (v_estate_id, p_subject, v_from, v_to, v_lv + 1, v_ref::public.app_role, null);
          end if;
        end loop;
      end loop;
    end if;
  end loop;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate_id, auth.uid(), 'rpc:set_approval_rules', 'approval_rules', v_estate_id,
          jsonb_build_object('subject', p_subject, 'ranges', p_rows));
  perform private.approval_notify_role(v_estate_id, 'ketua_rw',
    'Matriks persetujuan diubah: ' || p_subject, 'Aturan persetujuan diubah oleh Super Admin.',
    '/admin/pengaturan/persetujuan', jsonb_build_object('subject', p_subject));
end;
$$;
revoke execute on function public.set_approval_rules(text, jsonb) from public, anon;
grant execute on function public.set_approval_rules(text, jsonb) to authenticated;

-- ---- flows: same functions as before, asking the matrix for the approvers of a level ---------------------------

create or replace function public.record_cash_transaction(
  p_cash_account_id uuid,
  p_category_id uuid,
  p_direction public.cash_direction,
  p_amount bigint,
  p_trx_date date,
  p_description text,
  p_attachment_paths text[] default '{}',
  p_vendor_id uuid default null,
  p_ticket_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_status public.cash_tx_status := 'posted';
  v_id uuid;
  v_gated boolean := false;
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

  if p_cash_account_id is null or p_category_id is null or p_direction is null
     or p_amount is null or p_amount <= 0 or p_trx_date is null
     or nullif(trim(coalesce(p_description, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.cash_accounts ca
    where ca.id = p_cash_account_id
      and ca.estate_id = v_estate_id
      and ca.is_active = true
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.cash_categories cc
    where cc.id = p_category_id
      and cc.estate_id = v_estate_id
      and cc.direction = p_direction
      and cc.is_active = true
  ) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  -- Whether an outflow needs approval, and from whom, comes from the approval matrix.
  if p_direction = 'out' then
    v_gated := private.approval_needs(v_estate_id, 'cash_expense', p_amount);
    if v_gated then
      v_status := 'pending_approval';
    end if;
  end if;

  insert into public.cash_transactions (
    estate_id, cash_account_id, category_id, direction, amount, trx_date,
    description, attachment_paths, vendor_id, maintenance_ticket_id,
    status, is_reclassification, created_by
  ) values (
    v_estate_id, p_cash_account_id, p_category_id, p_direction, p_amount, p_trx_date,
    left(trim(p_description), 500), coalesce(p_attachment_paths, '{}'), p_vendor_id, p_ticket_id,
    v_status, false, v_uid
  ) returning id into v_id;

  if v_status = 'pending_approval' then
    perform private.approval_notify_level(
      v_estate_id, 'cash_expense', p_amount, 1::smallint,
      'Pengeluaran Rp ' || replace(trim(to_char(p_amount, '999,999,999,999')), ',', '.') || ' perlu persetujuan',
      left(trim(p_description), 140),
      '/admin/kas/transaksi',
      jsonb_build_object('cash_transaction_id', v_id)
    );
  end if;

  return v_id;
end;
$$;

create or replace function public.approve_cash_transaction(
  p_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_tx public.cash_transactions;
  v_next record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not private.has_any_role(array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_tx from public.cash_transactions where id = p_id for update;
  if v_tx.id is null or v_tx.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_tx.status <> 'pending_approval' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  -- The matrix says who decides the next level: wrong role, the requester and a repeat approver are refused there.
  select * into v_next from private.approval_next_level(
    v_estate_id, 'cash_expense', v_tx.amount, v_tx.approval_level, v_tx.created_by, 'cash_transactions', p_id);

  perform private.approval_log(v_estate_id, 'cash_expense', 'cash_transactions', p_id, v_next.o_level, v_next.o_role, v_next.o_estate_role_id, 'approved', p_note);

  if v_next.o_is_final then
    update public.cash_transactions
    set status = 'posted',
        approval_level = v_next.o_level,
        approved_by = v_uid,
        approved_at = now(),
        description = case
          when nullif(trim(coalesce(p_note, '')), '') is not null
            then left(v_tx.description || ' [Disetujui ' || v_next.o_label || ': ' || trim(p_note) || ']', 500)
          else v_tx.description
        end,
        updated_at = now()
    where id = p_id;
  else
    update public.cash_transactions set approval_level = v_next.o_level, updated_at = now() where id = p_id;
    perform private.approval_notify_level(v_estate_id, 'cash_expense', v_tx.amount, (v_next.o_level + 1)::smallint,
      'Pengeluaran Rp ' || replace(trim(to_char(v_tx.amount, '999,999,999,999')), ',', '.') || ' menunggu persetujuan tingkat ' || (v_next.o_level + 1),
      left(v_tx.description, 140),
      '/admin/kas/transaksi',
      jsonb_build_object('cash_transaction_id', p_id)
    );
  end if;
end;
$$;

create or replace function public.reject_cash_transaction(
  p_id uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_tx public.cash_transactions;
  v_next record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not private.has_any_role(array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_tx from public.cash_transactions where id = p_id for update;
  if v_tx.id is null or v_tx.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_tx.status <> 'pending_approval' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_next from private.approval_next_level(
    v_estate_id, 'cash_expense', v_tx.amount, v_tx.approval_level, v_tx.created_by, 'cash_transactions', p_id);
  perform private.approval_log(v_estate_id, 'cash_expense', 'cash_transactions', p_id, v_next.o_level, v_next.o_role, v_next.o_estate_role_id, 'rejected', p_note);

  update public.cash_transactions
  set status = 'rejected',
      void_reason = trim(p_note),
      voided_by = v_uid,
      voided_at = now(),
      updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.waive_bill(
  p_bill_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
  v_gated boolean;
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

  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'unpaid' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  -- Who approves a waiver of this amount comes from the approval matrix. When the matrix asks for nobody at
  -- this amount, the waiver takes effect at once.
  v_gated := private.approval_needs(v_estate_id, 'bill_waiver', v_bill.amount);

  if not v_gated then
    update public.bills
    set status = 'waived',
        waived_reason = trim(p_reason),
        waived_by = v_uid,
        waive_approved_by = v_uid,
        waiver_level = 0,
        updated_at = now()
    where id = p_bill_id;
    return;
  end if;

  update public.bills
  set status = 'waiver_pending',
      waived_reason = trim(p_reason),
      waived_by = v_uid,
      waiver_level = 0,
      updated_at = now()
  where id = p_bill_id;

  perform private.approval_notify_level(
    v_estate_id, 'bill_waiver', v_bill.amount, 1::smallint,
    'Pengajuan pembebasan tagihan menunggu persetujuan',
    'Alasan: ' || trim(p_reason),
    '/admin/tagihan',
    jsonb_build_object('bill_id', p_bill_id)
  );
end;
$$;

create or replace function public.approve_waiver(
  p_bill_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
  v_next record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not private.has_any_role(array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'waiver_pending' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  select * into v_next from private.approval_next_level(
    v_estate_id, 'bill_waiver', v_bill.amount, v_bill.waiver_level, v_bill.waived_by, 'bills', p_bill_id);
  perform private.approval_log(v_estate_id, 'bill_waiver', 'bills', p_bill_id, v_next.o_level, v_next.o_role, v_next.o_estate_role_id, 'approved', p_note);

  if v_next.o_is_final then
    update public.bills
    set status = 'waived',
        waive_approved_by = v_uid,
        waiver_level = v_next.o_level,
        waived_reason = case
          when nullif(trim(coalesce(p_note, '')), '') is not null
            then v_bill.waived_reason || ' (' || v_next.o_label || ': ' || trim(p_note) || ')'
          else v_bill.waived_reason
        end,
        updated_at = now()
    where id = p_bill_id;
  else
    update public.bills set waiver_level = v_next.o_level, updated_at = now() where id = p_bill_id;
    perform private.approval_notify_level(v_estate_id, 'bill_waiver', v_bill.amount, (v_next.o_level + 1)::smallint,
      'Pembebasan tagihan menunggu persetujuan tingkat ' || (v_next.o_level + 1),
      'Alasan: ' || v_bill.waived_reason,
      '/admin/tagihan',
      jsonb_build_object('bill_id', p_bill_id)
    );
  end if;
end;
$$;

create or replace function public.reject_waiver(
  p_bill_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
  v_next record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not private.has_any_role(array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'waiver_pending' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  select * into v_next from private.approval_next_level(
    v_estate_id, 'bill_waiver', v_bill.amount, v_bill.waiver_level, v_bill.waived_by, 'bills', p_bill_id);
  perform private.approval_log(v_estate_id, 'bill_waiver', 'bills', p_bill_id, v_next.o_level, v_next.o_role, v_next.o_estate_role_id, 'rejected', p_note);

  update public.bills
  set status = 'unpaid',
      waived_reason = case
        when nullif(trim(coalesce(p_note, '')), '') is not null then trim(p_note)
        else null
      end,
      waived_by = null,
      waiver_level = 0,
      updated_at = now()
  where id = p_bill_id;
end;
$$;

create or replace function public.request_asset_loan(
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
  v_gated boolean;
  v_needs boolean;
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

  -- A loan waits when the asset says so or when the approval matrix names an approver for loans.
  v_gated := private.approval_needs(v_estate_id, 'asset_loan', 0);
  v_needs := v_asset.requires_approval or v_gated;

  insert into public.asset_loans (
    estate_id, asset_id, unit_id, borrower_id, quantity, start_at, end_at, purpose, event_id, status, decided_at
  )
  values (v_estate_id, v_asset.id, v_unit_id, v_user_id, p_quantity, p_start_at, p_end_at,
    btrim(p_purpose), p_event_id,
    case when v_needs then 'requested'::public.loan_status else 'approved'::public.loan_status end,
    case when not v_needs then now() end)
  returning * into v_loan;
  if v_loan.status = 'approved' then
    perform private.create_asset_rental_bill(v_loan, v_asset);
    perform private.notify_asset_loan(v_loan, v_asset);
  end if;
  if v_loan.status = 'requested' and v_gated then
    perform private.approval_notify_level(
      v_estate_id, 'asset_loan', 0, 1::smallint,
      'Peminjaman ' || v_asset.name || ' menunggu persetujuan',
      left(btrim(p_purpose), 140),
      '/admin/aset',
      jsonb_build_object('asset_loan_id', v_loan.id)
    );
  end if;
  return v_loan.id;
end;
$$;

create or replace function public.decide_asset_loan(p_loan_id uuid, p_decision text, p_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_asset public.assets;
  v_loan public.asset_loans;
  v_matrix boolean;
  v_next record;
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

  if not found then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_loan from public.asset_loans l
    where l.estate_id = v_estate_id and l.id = p_loan_id for update;
  -- With an approval matrix for loans the matrix decides who may act; without one the asset's managers do.
  v_matrix := exists (select 1 from private.approval_chain(v_estate_id, 'asset_loan', 0));
  if not v_matrix and not private.can_manage_asset_loan(v_estate_id, v_asset.id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_loan.status <> 'requested' or (p_decision = 'approve' and v_loan.end_at <= now()) then
    raise exception 'asset.invalid_loan_status' using errcode = 'P0001';
  end if;
  if p_decision = 'approve' then
    perform private.check_asset_loan_capacity(v_asset, v_loan.quantity, v_loan.start_at, v_loan.end_at);
  end if;

  if v_matrix then
    select * into v_next from private.approval_next_level(
      v_estate_id, 'asset_loan', 0, v_loan.approval_level, v_loan.borrower_id, 'asset_loans', p_loan_id);
    perform private.approval_log(v_estate_id, 'asset_loan', 'asset_loans', p_loan_id, v_next.o_level, v_next.o_role, v_next.o_estate_role_id,
      case when p_decision = 'approve' then 'approved' else 'rejected' end, p_reason);
    if p_decision = 'approve' and not v_next.o_is_final then
      update public.asset_loans set approval_level = v_next.o_level where id = p_loan_id;
      perform private.approval_notify_level(v_estate_id, 'asset_loan', 0, (v_next.o_level + 1)::smallint,
        'Peminjaman ' || v_asset.name || ' menunggu persetujuan tingkat ' || (v_next.o_level + 1),
        left(v_loan.purpose, 140),
        '/admin/aset',
        jsonb_build_object('asset_loan_id', p_loan_id)
      );
      return;
    end if;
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

create or replace function public.void_receipt(
  p_receipt_id uuid,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_receipt public.receipts;
  v_amount bigint;
  v_gated boolean;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (
    private.has_role_fresh('bendahara')
    or private.has_role_fresh('ketua_rw')
    or private.has_role_fresh('super_admin')
  ) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_receipt from public.receipts where id = p_receipt_id for update;
  if v_receipt.id is null or v_receipt.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_receipt.voided_at is not null then
    raise exception 'billing.payment_not_pending' using errcode = 'P0001';
  end if;

  select p.amount into v_amount from public.payments p where p.id = v_receipt.payment_id;
  v_gated := private.approval_needs(v_estate_id, 'receipt_void', coalesce(v_amount, 0));

  if not v_gated then
    perform private.do_void_receipt(p_receipt_id, p_reason, v_uid);
    return 'voided';
  end if;

  if exists (select 1 from public.approval_requests r where r.ref_table = 'receipts' and r.ref_id = p_receipt_id and r.status = 'pending') then
    raise exception 'approval.request_pending' using errcode = 'P0001';
  end if;
  insert into public.approval_requests (estate_id, subject, ref_table, ref_id, amount, reason, requested_by)
  values (v_estate_id, 'receipt_void', 'receipts', p_receipt_id, coalesce(v_amount, 0), trim(p_reason), v_uid);
  perform private.approval_notify_level(
    v_estate_id, 'receipt_void', coalesce(v_amount, 0), 1::smallint,
    'Pembatalan kuitansi ' || v_receipt.number || ' menunggu persetujuan',
    'Alasan: ' || left(trim(p_reason), 140),
    '/admin/persetujuan',
    jsonb_build_object('receipt_id', p_receipt_id)
  );
  return 'pending_approval';
end;
$$;

create or replace function public.publish_levy(p_levy_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_levy public.levies;
  v_total bigint;
  v_gated boolean;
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

  select * into v_levy from public.levies where id = p_levy_id for update;
  if v_levy.id is null or v_levy.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_levy.status <> 'draft' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  -- The amount the matrix looks at is everything the levy will bill.
  v_total := v_levy.amount * private.billable_house_count(v_estate_id, v_levy.audience_rt_ids);
  v_gated := private.approval_needs(v_estate_id, 'levy_publish', v_total);

  if not v_gated then
    return private.do_publish_levy(p_levy_id);
  end if;

  if exists (select 1 from public.approval_requests r where r.ref_table = 'levies' and r.ref_id = p_levy_id and r.status = 'pending') then
    raise exception 'approval.request_pending' using errcode = 'P0001';
  end if;
  insert into public.approval_requests (estate_id, subject, ref_table, ref_id, amount, reason, requested_by)
  values (v_estate_id, 'levy_publish', 'levies', p_levy_id, v_total, v_levy.name, v_uid);
  perform private.approval_notify_level(
    v_estate_id, 'levy_publish', v_total, 1::smallint,
    'Penerbitan iuran ' || v_levy.name || ' menunggu persetujuan',
    'Total tagihan Rp ' || replace(trim(to_char(v_total, '999,999,999,999')), ',', '.'),
    '/admin/persetujuan',
    jsonb_build_object('levy_id', p_levy_id)
  );
  return -1;
end;
$$;

create or replace function public.decide_approval_request(
  p_request_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_req public.approval_requests;
  v_next record;
  v_label text;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if not private.has_any_role(array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject')
     or (p_decision = 'reject' and nullif(trim(coalesce(p_reason, '')), '') is null) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_req from public.approval_requests where id = p_request_id for update;
  if v_req.id is null or v_req.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_next from private.approval_next_level(
    v_estate_id, v_req.subject, v_req.amount, v_req.level_done, v_req.requested_by, v_req.ref_table, v_req.ref_id);
  perform private.approval_log(v_estate_id, v_req.subject, v_req.ref_table, v_req.ref_id, v_next.o_level, v_next.o_role, v_next.o_estate_role_id,
    case when p_decision = 'approve' then 'approved' else 'rejected' end, p_reason);

  v_label := case v_req.subject when 'receipt_void' then 'Pembatalan kuitansi' else 'Penerbitan iuran' end;

  if p_decision = 'reject' then
    update public.approval_requests set status = 'rejected', decided_at = now() where id = p_request_id;
    perform private.notify_users(v_estate_id, array[v_req.requested_by], 'approval',
      v_label || ' ditolak', left(trim(p_reason), 140), '/admin/persetujuan',
      jsonb_build_object('approval_request_id', p_request_id), 'normal', true);
    return;
  end if;

  if not v_next.o_is_final then
    update public.approval_requests set level_done = v_next.o_level where id = p_request_id;
    perform private.approval_notify_level(v_estate_id, v_req.subject, v_req.amount, (v_next.o_level + 1)::smallint,
      v_label || ' menunggu persetujuan tingkat ' || (v_next.o_level + 1),
      left(coalesce(v_req.reason, ''), 140),
      '/admin/persetujuan',
      jsonb_build_object('approval_request_id', p_request_id)
    );
    return;
  end if;

  -- Mark it approved first: the levy guard lets the publication through only once nothing is pending.
  update public.approval_requests set status = 'approved', level_done = v_next.o_level, decided_at = now() where id = p_request_id;
  if v_req.subject = 'receipt_void' then
    perform private.do_void_receipt(v_req.ref_id, v_req.reason, v_req.requested_by);
  else
    perform private.do_publish_levy(v_req.ref_id);
  end if;
  perform private.notify_users(v_estate_id, array[v_req.requested_by], 'approval',
    v_label || ' disetujui', left(coalesce(v_req.reason, ''), 140), '/admin/persetujuan',
    jsonb_build_object('approval_request_id', p_request_id), 'normal', true);
end;
$$;
drop function public.list_pending_approvals();

create or replace function public.list_pending_approvals()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_out jsonb := '[]'::jsonb;
  v_req record;
  v_title text;
  v_detail text;
  v_next jsonb;
  v_can boolean;
begin
  if v_estate_id is null or not private.is_board() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  for v_req in
    select r.*, coalesce(pr.full_name, 'Pengurus') as requester_name
    from public.approval_requests r
    left join public.profiles pr on pr.id = r.requested_by
    where r.estate_id = v_estate_id and r.status = 'pending'
    order by r.created_at
  loop
    if v_req.subject = 'receipt_void' then
      select 'Batalkan kuitansi ' || rc.number, coalesce(un.label || ' · ', '') || 'Alasan: ' || coalesce(v_req.reason, '')
      into v_title, v_detail
      from public.receipts rc
      left join public.units un on un.id = rc.unit_id
      where rc.id = v_req.ref_id;
    else
      select 'Terbitkan iuran ' || lv.name,
             private.billable_house_count(v_estate_id, lv.audience_rt_ids) || ' rumah, Rp ' || replace(trim(to_char(lv.amount, '999,999,999,999')), ',', '.') || ' per rumah'
      into v_title, v_detail
      from public.levies lv where lv.id = v_req.ref_id;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
             'ref', coalesce(c.approver_role::text, 'custom:' || c.approver_estate_role_id::text),
             'name', case when c.approver_role is not null then private.role_display(v_estate_id, c.approver_role)
                          else (select er.name from public.estate_roles er where er.id = c.approver_estate_role_id) end)), '[]'::jsonb),
           coalesce(bool_or(private.holds_approver(v_estate_id, c.approver_role, c.approver_estate_role_id)), false)
    into v_next, v_can
    from private.approval_chain(v_estate_id, v_req.subject, v_req.amount) c
    where c.level = v_req.level_done + 1;
    v_can := (v_can or private.has_role_fresh('super_admin'))
      and jsonb_array_length(v_next) > 0
      and v_req.requested_by <> v_uid
      and not exists (select 1 from public.approval_steps s where s.ref_table = v_req.ref_table and s.ref_id = v_req.ref_id and s.decided_by = v_uid and s.decision = 'approved');
    v_out := v_out || jsonb_build_object(
      'id', v_req.id, 'subject', v_req.subject, 'title', v_title, 'detail', v_detail,
      'amount', v_req.amount, 'level_done', v_req.level_done, 'next_approvers', v_next,
      'requested_by_name', v_req.requester_name, 'created_at', v_req.created_at, 'can_decide', coalesce(v_can, false),
      'mine', v_req.requested_by = v_uid
    );
  end loop;
  return v_out;
end;
$$;
revoke execute on function public.list_pending_approvals() from public, anon;
grant execute on function public.list_pending_approvals() to authenticated;
