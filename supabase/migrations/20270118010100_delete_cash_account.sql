-- Migration 20270118010100: a cash / bank account can be deleted, but only while it holds nothing.
-- Financial data is never deleted (docs README rule 8), so an account with a balance, any cash transaction, any
-- payment sent to it, or a place in the settings or a levy stays; the treasurer deactivates it instead.
-- The table keeps no DELETE grant: this RPC is the only way, and it writes an audit row.

create function public.delete_cash_account(p_account_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_acc public.cash_accounts;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_acc from public.cash_accounts
  where id = p_account_id and estate_id = v_estate_id
  for update;
  if v_acc.id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_acc.opening_balance <> 0 then
    raise exception 'finance.account_has_balance' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cash_transactions t where t.cash_account_id = p_account_id) then
    raise exception 'finance.account_has_transactions' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments p where p.cash_account_id = p_account_id)
     or exists (select 1 from public.levies l where l.cash_account_id = p_account_id)
     or exists (
       select 1 from public.estate_settings s
       where s.default_payment_cash_account_id = p_account_id
          or s.ipl_payment_cash_account_id = p_account_id
          or s.levy_payment_cash_account_id = p_account_id
     ) then
    raise exception 'finance.account_in_use' using errcode = 'P0001';
  end if;

  delete from public.cash_accounts where id = p_account_id and estate_id = v_estate_id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data)
  values (v_estate_id, auth.uid(), 'rpc:delete_cash_account', 'cash_accounts', p_account_id,
          jsonb_build_object('name', v_acc.name, 'type', v_acc.type));
end;
$$;
revoke execute on function public.delete_cash_account(uuid) from public, anon;
grant execute on function public.delete_cash_account(uuid) to authenticated;
