-- Migration 010600: Report permission helpers must run as definer because the report policies call them
-- as `authenticated`, which has no USAGE on schema private (found while linking reports to tickets, T4.02).
-- Without this a staff member reading report_events or reports directly fails with 42501.

create or replace function private.can_manage_report(p_rt_id uuid, p_category public.report_category)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.aal2() and (
    private.has_role_fresh('super_admin') or private.has_role_fresh('ketua_rw')
    or private.has_role_fresh('sekretaris') or private.is_rt_head_of_fresh(p_rt_id)
    or (p_category = 'security' and private.has_role_fresh('koordinator_security'))
  )
$$;

create or replace function private.can_review_report(p_rt_id uuid, p_category public.report_category)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.can_manage_report(p_rt_id, p_category)
    or (p_category = 'security' and private.has_role_fresh('security'))
$$;
