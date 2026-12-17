-- Where a requested loan stands in the approval matrix: how many levels are done, who is next, and whether the
-- caller may act. The admin loan list uses it to show progress and to offer Setujui/Tolak only to the one who can
-- take the next level (before, a card kept its buttons after a level-1 approval and a second click was refused).
-- Returns nothing when the estate has no matrix rule for loans: the asset's managers decide then, as before.
create or replace function public.get_asset_loan_approvals(p_loan_ids uuid[])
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
  v_loan record;
  v_next jsonb;
  v_can boolean;
  v_mine boolean;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_loan_ids is null or array_length(p_loan_ids, 1) is null
     or not exists (select 1 from private.approval_chain(v_estate_id, 'asset_loan', 0)) then
    return v_out;
  end if;
  for v_loan in
    select l.id, l.approval_level, l.borrower_id
    from public.asset_loans l
    where l.estate_id = v_estate_id and l.id = any (p_loan_ids) and l.status = 'requested'
      and (l.borrower_id = v_uid or private.is_board())
  loop
    select coalesce(jsonb_agg(jsonb_build_object(
             'ref', coalesce(c.approver_role::text, 'custom:' || c.approver_estate_role_id::text),
             'name', case when c.approver_role is not null then private.role_display(v_estate_id, c.approver_role)
                          else (select er.name from public.estate_roles er where er.id = c.approver_estate_role_id) end)), '[]'::jsonb),
           coalesce(bool_or(private.holds_approver(v_estate_id, c.approver_role, c.approver_estate_role_id)), false)
    into v_next, v_can
    from private.approval_chain(v_estate_id, 'asset_loan', 0) c
    where c.level = v_loan.approval_level + 1;
    v_mine := exists (
      select 1 from public.approval_steps s
      where s.ref_table = 'asset_loans' and s.ref_id = v_loan.id and s.decided_by = v_uid and s.decision = 'approved');
    v_can := (v_can or private.has_role_fresh('super_admin'))
      and jsonb_array_length(v_next) > 0
      and v_loan.borrower_id <> v_uid
      and not v_mine;
    v_out := v_out || jsonb_build_object(
      'loan_id', v_loan.id, 'level_done', v_loan.approval_level, 'next_approvers', v_next,
      'can_decide', coalesce(v_can, false), 'approved_by_me', v_mine);
  end loop;
  return v_out;
end;
$$;
revoke execute on function public.get_asset_loan_approvals(uuid[]) from public, anon;
grant execute on function public.get_asset_loan_approvals(uuid[]) to authenticated;
