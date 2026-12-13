-- Migration 20261219010100: one aggregate call for the admin dashboard's community and security widgets.
-- Counts only (no names, no free text), estate scoped, and every section is null for a role that
-- may not read that data, so the dashboard never has to call something that would say "forbidden".
-- Each section mirrors the read rule of the page it summarises:
--   reports      /admin/laporan      -> private.can_review_report per row (aal2, ketua_rt limited to their RT)
--   tickets      /admin/maintenance  -> super_admin, ketua_rw, ketua_rt, bendahara, sekretaris
--   panic        /admin/panic        -> panic_board_access / panic_response_role (aal2) for the four panic roles
--   visitors     visitor_logs RLS    -> super_admin, ketua_rw, koordinator_security
--   guards       /admin/security/jadwal -> super_admin, ketua_rw, koordinator_security

create or replace function public.get_admin_dashboard_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_reports jsonb := null;
  v_tickets jsonb := null;
  v_panic jsonb := null;
  v_visitors jsonb := null;
  v_guards jsonb := null;
begin
  if v_estate_id is null or auth.uid() is null or not private.is_board() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if private.has_any_role(array['super_admin','ketua_rw','ketua_rt','sekretaris','koordinator_security'])
     and private.aal2() then
    select jsonb_build_object(
      'new', count(*) filter (where r.status = 'new'),
      'in_progress', count(*) filter (where r.status = 'in_progress'),
      'resolved', count(*) filter (where r.status = 'resolved'),
      'rejected', count(*) filter (where r.status = 'rejected')
    ) into v_reports
    from public.reports r
    where r.estate_id = v_estate_id
      and private.can_review_report(r.rt_id, r.category);
  end if;

  if private.has_any_role(array['super_admin','ketua_rw','ketua_rt','bendahara','sekretaris']) then
    select jsonb_build_object(
      'open', count(*) filter (where t.status = 'open'),
      'scheduled', count(*) filter (where t.status = 'scheduled'),
      'in_progress', count(*) filter (where t.status = 'in_progress'),
      'done', count(*) filter (where t.status = 'done'),
      'cancelled', count(*) filter (where t.status = 'cancelled')
    ) into v_tickets
    from public.maintenance_tickets t
    where t.estate_id = v_estate_id;
  end if;

  if private.has_any_role(array['super_admin','ketua_rw','ketua_rt','koordinator_security'])
     and (private.panic_board_access() or private.panic_response_role()) then
    select jsonb_build_object(
      'active', count(*) filter (where e.status = 'active'),
      'acknowledged', count(*) filter (where e.status = 'acknowledged')
    ) into v_panic
    from public.panic_events e
    where e.estate_id = v_estate_id
      and e.status in ('active', 'acknowledged');
  end if;

  if private.has_any_role(array['super_admin','ketua_rw','koordinator_security']) then
    select jsonb_build_object(
      'inside', count(*),
      'overdue', count(*) filter (where l.check_in_at <= now() - interval '24 hours')
    ) into v_visitors
    from public.visitor_logs l
    where l.estate_id = v_estate_id
      and l.status = 'checked_in';

    select jsonb_build_object('on_duty', count(*)) into v_guards
    from public.v_security_on_duty d
    where d.estate_id = v_estate_id;
  end if;

  return jsonb_build_object(
    'reports', v_reports,
    'tickets', v_tickets,
    'panic', v_panic,
    'visitors', v_visitors,
    'guards', v_guards
  );
end;
$$;

revoke all on function public.get_admin_dashboard_summary() from public, anon, authenticated;
grant execute on function public.get_admin_dashboard_summary() to authenticated;
