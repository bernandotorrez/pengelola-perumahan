-- Migration 20270115020100: an occupant sees the bills of the month they moved in (D65).
--
-- Occupants (not recorded owners) only see bills, payments and receipts from their move-in on, so a new tenant
-- does not inherit the previous occupant's arrears. Bills are monthly and dated the 1st, while a move-in date is
-- any day: someone who moved in on the 18th could not see, nor pay, the bill of that same month, yet the
-- treasurer saw it as unpaid and the compliance dashboard counted it. The rule now starts at the first day of the
-- move-in month. Every policy and RPC that compares against the move-in date reads it through this helper
-- (bills_select, payments_select, receipts_select, get_unit_balance, the installment RPCs), so one change covers all.
create or replace function private.my_move_in()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select date_trunc('month', nullif(auth.jwt() ->> 'household_move_in', '')::date)::date
$$;
