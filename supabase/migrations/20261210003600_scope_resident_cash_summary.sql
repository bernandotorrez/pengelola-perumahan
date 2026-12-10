alter function public.get_cash_summary(date, date, uuid) set schema private;
revoke all on function private.get_cash_summary(date, date, uuid) from public, anon, authenticated;

create function public.get_cash_summary(
  p_from date,
  p_to date,
  p_cash_account_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.has_role('warga') or private.is_board()) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  return private.get_cash_summary(p_from, p_to, p_cash_account_id);
end;
$$;

revoke all on function public.get_cash_summary(date, date, uuid) from public, anon, authenticated;
grant execute on function public.get_cash_summary(date, date, uuid) to authenticated;
