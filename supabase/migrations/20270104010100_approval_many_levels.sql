-- Approval matrix: an estate can chain as many approval levels as it wants (up to eight), not just two.
-- Only the cap in set_approval_rules and a check on approval_rules.level stood in the way; the engine
-- (approval_next_level, approval_chain, the flow functions) already walks any number of levels.

create function private.approval_max_levels()
returns integer
language sql
immutable
set search_path = ''
as $$ select 8 $$;

do $$
declare
  v_name text;
begin
  for v_name in
    select conname from pg_constraint
    where conrelid = 'public.approval_rules'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%level%0, 1, 2%'
  loop
    execute format('alter table public.approval_rules drop constraint %I', v_name);
  end loop;
end $$;
alter table public.approval_rules add constraint approval_rules_level_range check (level between 0 and 8);

-- levels: up to eight entries (private.approval_max_levels); an entry is one approver or an array of approvers (any of them may approve).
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
    if jsonb_array_length(v_levels) > private.approval_max_levels() then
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
