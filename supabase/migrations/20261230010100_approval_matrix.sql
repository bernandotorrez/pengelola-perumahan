-- Migration 20261230010100: approval matrix (docs D52, docs/superpowers/specs/2026-12-29-approval-matrix-design.md).
-- Who has to approve what, above which amount, is now data the Super Admin sets instead of code. This migration
-- holds the rules, the decision log, the helpers every flow calls, and the settings RPCs. The flows themselves
-- (cash expenses, waivers, asset loans, receipt voids, levy publishing) call these helpers in the migrations after it.
--
-- A range "levels: []" means no approval; one role is one level. Without any stored row for a process the built-in
-- default applies, which is what the application did before: expenses at or above the saved threshold and every
-- waiver go to the Ketua RW, everything else needs no approval. Saving a matrix replaces the default for that process.

create table public.approval_rules (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  subject text not null check (subject in ('cash_expense', 'bill_waiver', 'receipt_void', 'levy_publish', 'asset_loan')),
  amount_from bigint not null check (amount_from >= 0),
  amount_to bigint check (amount_to is null or amount_to >= amount_from),
  level smallint not null check (level in (0, 1, 2)),
  approver_role public.app_role,
  created_at timestamptz not null default now(),
  check ((level = 0) = (approver_role is null)),
  unique (estate_id, subject, amount_from, level)
);
create index approval_rules_estate_subject_idx on public.approval_rules (estate_id, subject);
alter table public.approval_rules enable row level security;
revoke all on table public.approval_rules from anon, authenticated;
grant select on table public.approval_rules to authenticated;
create policy approval_rules_select on public.approval_rules
  for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_board()));

-- One row per decision at one level; never changed or deleted.
create table public.approval_steps (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  subject text not null,
  ref_table text not null,
  ref_id uuid not null,
  level smallint not null,
  approver_role public.app_role not null,
  decided_by uuid not null references auth.users(id),
  decision text not null check (decision in ('approved', 'rejected')),
  reason text,
  decided_at timestamptz not null default now()
);
create unique index approval_steps_one_approval_idx on public.approval_steps (ref_table, ref_id, level) where decision = 'approved';
create index approval_steps_ref_idx on public.approval_steps (ref_table, ref_id);
alter table public.approval_steps enable row level security;
revoke all on table public.approval_steps from anon, authenticated;
grant select on table public.approval_steps to authenticated;
create policy approval_steps_select on public.approval_steps
  for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_board()));
create trigger prevent_delete before delete on public.approval_steps for each row execute function private.prevent_delete();

-- A request for something that has no pending state of its own: voiding a receipt, publishing a levy.
create table public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  subject text not null check (subject in ('receipt_void', 'levy_publish')),
  ref_table text not null,
  ref_id uuid not null,
  amount bigint not null default 0,
  reason text,
  requested_by uuid not null references auth.users(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  level_done smallint not null default 0,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index approval_requests_one_pending_idx on public.approval_requests (ref_table, ref_id) where status = 'pending';
alter table public.approval_requests enable row level security;
revoke all on table public.approval_requests from anon, authenticated;
grant select on table public.approval_requests to authenticated;
create policy approval_requests_select on public.approval_requests
  for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_board()));
create trigger prevent_delete before delete on public.approval_requests for each row execute function private.prevent_delete();

-- Built-in defaults: today's behaviour.
create or replace function private.approval_default_rules(p_estate_id uuid, p_subject text)
returns table (amount_from bigint, amount_to bigint, level smallint, approver_role public.app_role)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_threshold bigint;
begin
  if p_subject = 'cash_expense' then
    select coalesce(s.expense_approval_threshold, 2000000) into v_threshold
    from public.estate_settings s where s.estate_id = p_estate_id;
    v_threshold := coalesce(v_threshold, 2000000);
    if v_threshold > 0 then
      return query select 0::bigint, (v_threshold - 1)::bigint, 0::smallint, null::public.app_role;
    end if;
    return query select v_threshold, null::bigint, 1::smallint, 'ketua_rw'::public.app_role;
  elsif p_subject = 'bill_waiver' then
    return query select 0::bigint, null::bigint, 1::smallint, 'ketua_rw'::public.app_role;
  else
    return query select 0::bigint, null::bigint, 0::smallint, null::public.app_role;
  end if;
end;
$$;

create or replace function private.approval_effective_rules(p_estate_id uuid, p_subject text)
returns table (amount_from bigint, amount_to bigint, level smallint, approver_role public.app_role)
language sql
stable
security definer
set search_path = ''
as $$
  select r.amount_from, r.amount_to, r.level, r.approver_role
  from public.approval_rules r
  where r.estate_id = p_estate_id and r.subject = p_subject
  union all
  select d.amount_from, d.amount_to, d.level, d.approver_role
  from private.approval_default_rules(p_estate_id, p_subject) d
  where not exists (select 1 from public.approval_rules r2 where r2.estate_id = p_estate_id and r2.subject = p_subject)
$$;

-- The approvals an item of this amount needs, in order. Empty = none needed.
create or replace function private.approval_chain(p_estate_id uuid, p_subject text, p_amount bigint)
returns table (level smallint, approver_role public.app_role)
language sql
stable
security definer
set search_path = ''
as $$
  select e.level, e.approver_role
  from private.approval_effective_rules(p_estate_id, p_subject) e
  where e.level > 0
    and p_amount >= e.amount_from
    and (e.amount_to is null or p_amount <= e.amount_to)
  order by e.level
$$;

-- What the caller may decide next on an item that already has p_level_done approvals. Raises when the caller
-- may not: wrong role, the requester themself, or someone who approved an earlier level of the same item.
-- A Super Admin can stand in for any role (the matrix never locks the estate), but never for their own request.
-- Returns the level being decided and whether it is the last one.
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
begin
  select c.level, c.approver_role into o_level, o_role
  from private.approval_chain(p_estate_id, p_subject, p_amount) c
  where c.level = p_level_done + 1;
  if o_level is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  select max(c.level) into v_max from private.approval_chain(p_estate_id, p_subject, p_amount) c;
  o_is_final := o_level = v_max;

  if not (private.has_role_fresh(o_role) or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;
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
  p_level smallint, p_role public.app_role, p_decision text, p_reason text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.approval_steps (estate_id, subject, ref_table, ref_id, level, approver_role, decided_by, decision, reason)
  values (p_estate_id, p_subject, p_ref_table, p_ref_id, p_level, p_role, auth.uid(), p_decision, nullif(trim(coalesce(p_reason, '')), ''))
$$;

-- Tells everyone holding a role (and the Super Admins, who can stand in) that something waits for them.
create or replace function private.approval_notify_role(
  p_estate_id uuid, p_role public.app_role, p_title text, p_body text, p_link text, p_data jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uids uuid[];
begin
  select coalesce(array_agg(distinct ur.user_id), '{}'::uuid[]) into v_uids
  from public.user_roles ur
  where ur.estate_id = p_estate_id
    and ur.role in (p_role, 'super_admin')
    and ur.revoked_at is null
    and ur.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
  perform private.notify_users(p_estate_id, v_uids, 'approval', p_title, p_body, p_link, p_data, 'normal', true);
end;
$$;

create or replace function public.get_approval_matrix()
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
      select e.amount_from as f, e.amount_to as t,
             coalesce(jsonb_agg(e.approver_role order by e.level) filter (where e.level > 0), '[]'::jsonb) as lv
      from private.approval_effective_rules(v_estate_id, v_subject) e
      group by e.amount_from, e.amount_to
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

create or replace function private.approval_guard_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or auth.uid() is null or not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  return v_estate_id;
end;
$$;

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
  v_role text;
  v_lv integer;
begin
  if p_subject is null or p_subject not in ('cash_expense', 'bill_waiver', 'receipt_void', 'levy_publish', 'asset_loan')
     or p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  v_n := jsonb_array_length(p_rows);

  -- Check everything before touching the stored rules.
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
    for v_role in select jsonb_array_elements_text(v_levels) loop
      -- Loans are decided on the asset loan screen, which the treasurer cannot open.
      if not (v_role = any (v_allowed)) or (p_subject = 'asset_loan' and v_role = 'bendahara') then
        raise exception 'approval.invalid_role' using errcode = 'P0001';
      end if;
    end loop;
    if jsonb_array_length(v_levels) = 2 and (v_levels ->> 0) = (v_levels ->> 1) then
      raise exception 'approval.invalid_ranges' using errcode = 'P0001';
    end if;
    for v_role in select jsonb_array_elements_text(v_levels) loop
      if v_role <> 'super_admin' and not exists (
        select 1 from public.user_roles ur
        where ur.estate_id = v_estate_id and ur.role = v_role::public.app_role and ur.revoked_at is null
      ) then
        raise exception 'approval.role_unfilled' using errcode = 'P0001';
      end if;
    end loop;
    v_prev_to := coalesce(v_to, v_from);
  end loop;

  delete from public.approval_rules where estate_id = v_estate_id and subject = p_subject;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_from := (v_row ->> 'amount_from')::bigint;
    v_to := nullif(v_row ->> 'amount_to', '')::bigint;
    v_levels := coalesce(v_row -> 'levels', '[]'::jsonb);
    if jsonb_array_length(v_levels) = 0 then
      insert into public.approval_rules (estate_id, subject, amount_from, amount_to, level, approver_role)
      values (v_estate_id, p_subject, v_from, v_to, 0, null);
    else
      for v_lv in 0..jsonb_array_length(v_levels) - 1 loop
        insert into public.approval_rules (estate_id, subject, amount_from, amount_to, level, approver_role)
        values (v_estate_id, p_subject, v_from, v_to, v_lv + 1, (v_levels ->> v_lv)::public.app_role);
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

create or replace function public.reset_approval_rules(p_subject text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.approval_guard_admin();
begin
  if p_subject is null or p_subject not in ('cash_expense', 'bill_waiver', 'receipt_void', 'levy_publish', 'asset_loan') then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  delete from public.approval_rules where estate_id = v_estate_id and subject = p_subject;
  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate_id, auth.uid(), 'rpc:reset_approval_rules', 'approval_rules', v_estate_id, jsonb_build_object('subject', p_subject));
  perform private.approval_notify_role(v_estate_id, 'ketua_rw',
    'Matriks persetujuan diubah: ' || p_subject, 'Aturan persetujuan dikembalikan ke bawaan oleh Super Admin.',
    '/admin/pengaturan/persetujuan', jsonb_build_object('subject', p_subject));
end;
$$;
revoke execute on function public.reset_approval_rules(text) from public, anon;
grant execute on function public.reset_approval_rules(text) to authenticated;
