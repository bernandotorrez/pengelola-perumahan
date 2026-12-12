create function private.report_assignees(p_estate uuid, p_rt uuid, p_category public.report_category)
returns table (user_id uuid, full_name text)
language sql stable security definer
set search_path = ''
as $$
  select distinct p.id, p.full_name
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.estate_id = ur.estate_id
  where ur.estate_id = p_estate and ur.revoked_at is null and p.anonymized_at is null and (
    ur.role in ('super_admin','ketua_rw','sekretaris')
    or (ur.role = 'ketua_rt' and ur.rt_id = p_rt)
    or (ur.role = 'koordinator_security' and p_category = 'security')
  )
$$;

create function public.list_report_assignees(p_report_id uuid)
returns table (user_id uuid, full_name text)
language sql stable security definer
set search_path = ''
as $$
  select a.user_id, a.full_name
  from public.reports r
  cross join lateral private.report_assignees(r.estate_id, r.rt_id, r.category) a
  where r.estate_id = (select private.estate_id()) and r.id = p_report_id
    and private.can_manage_report(r.rt_id, r.category)
  order by a.full_name, a.user_id
$$;

create function public.assign_report(p_report_id uuid, p_user_id uuid default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_report public.reports%rowtype;
begin
  select * into v_report from public.reports where estate_id = v_estate and id = p_report_id for update;
  if not found or not private.can_manage_report(v_report.rt_id, v_report.category) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_report.status not in ('new', 'in_progress') then raise exception 'reports.assignment_unavailable'; end if;
  if p_user_id is not null and not exists (
    select 1 from private.report_assignees(v_estate, v_report.rt_id, v_report.category) a
    where a.user_id = p_user_id
  ) then
    raise exception 'reports.invalid_assignee';
  end if;
  update public.reports set assigned_to = p_user_id
    where estate_id = v_estate and id = p_report_id and assigned_to is distinct from p_user_id;
end;
$$;

create function public.update_report_status(p_report_id uuid, p_status public.report_status, p_note text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_report public.reports%rowtype;
  v_note text := nullif(btrim(p_note), '');
  v_status_label text;
begin
  select * into v_report from public.reports where estate_id = v_estate and id = p_report_id for update;
  if not found or not private.can_manage_report(v_report.rt_id, v_report.category) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_report.status = p_status then return; end if;

  if p_status is null or v_report.maintenance_ticket_id is not null or not (
    (v_report.status = 'new' and p_status in ('in_progress','rejected'))
    or (v_report.status = 'in_progress' and p_status in ('resolved','rejected'))
  ) then
    raise exception 'reports.invalid_status';
  end if;
  if v_note is null and p_status in ('resolved','rejected') then raise exception 'reports.note_required'; end if;
  if char_length(v_note) > 1000 then raise exception 'reports.invalid_comment'; end if;

  update public.reports
    set status = p_status, resolution_note = case when p_status = 'resolved' then v_note end,
      rejection_reason = case when p_status = 'rejected' then v_note end,
      resolved_at = case when p_status = 'resolved' then now() end
    where id = p_report_id and estate_id = v_estate;
  insert into public.report_events (estate_id, report_id, actor_id, from_status, to_status, note)
    values (v_estate, p_report_id, auth.uid(), v_report.status, p_status, v_note);
  v_status_label := case p_status when 'in_progress' then 'Diproses' when 'resolved' then 'Selesai' else 'Ditolak' end;
  perform private.notify_users(v_estate, array[v_report.reporter_id], 'report',
    'Laporan Anda: ' || v_status_label, v_report.title, '/lapor/' || p_report_id,
    jsonb_build_object('report_id', p_report_id, 'status', p_status));
end;
$$;

create function public.rate_report(p_report_id uuid, p_rating integer, p_comment text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_user uuid := auth.uid();
  v_status public.report_status;
  v_comment text := nullif(btrim(p_comment), '');
begin
  select status into v_status from public.reports
    where estate_id = v_estate and id = p_report_id and reporter_id = v_user for update;
  if not found then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if v_status <> 'resolved' then raise exception 'reports.rating_unavailable'; end if;
  if p_rating is null or p_rating not between 1 and 5 or char_length(v_comment) > 1000 then
    raise exception 'reports.invalid_rating';
  end if;
  update public.reports set rating = p_rating, rating_comment = v_comment
    where estate_id = v_estate and id = p_report_id and reporter_id = v_user;
end;
$$;

revoke all on function private.report_assignees(uuid, uuid, public.report_category), public.list_report_assignees(uuid),
  public.assign_report(uuid, uuid), public.update_report_status(uuid, public.report_status, text),
  public.rate_report(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.list_report_assignees(uuid), public.assign_report(uuid, uuid),
  public.update_report_status(uuid, public.report_status, text), public.rate_report(uuid, integer, text) to authenticated;
