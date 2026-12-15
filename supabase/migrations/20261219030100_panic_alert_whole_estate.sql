-- An emergency signal that is still running after the 10 second cancellation window now reaches
-- everyone in the estate, not only the sender's block: every verified resident plus all staff
-- (guards and board members). The sender is excluded. The first stage (guard on duty and the RT
-- chair) and the cancellation window are unchanged, so a cancelled alert still alerts nobody else.
--
-- Pending sign-ups are left out on purpose: they are not verified members and the emergency
-- screen is closed to them. Anyone alerted here is already a recipient when the escalation stage
-- runs, so escalation only marks the alert as escalated; it no longer has new people to add.

create or replace function private.get_panic_dispatch_targets(p_event_id uuid, p_stage public.panic_stage)
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  with event as (
    select id, estate_id, rt_id, block_id, triggered_by from public.panic_events where id = p_event_id
  ), staff as (
    select e.estate_id, ur.user_id, ur.role, ur.rt_id
    from event e join public.user_roles ur on ur.estate_id = e.estate_id
    join public.profiles pr on pr.id = ur.user_id and pr.estate_id = e.estate_id
    where ur.revoked_at is null and pr.anonymized_at is null
  ), on_duty as (
    select s.user_id from public.v_security_on_duty s
    join staff sr on sr.estate_id = s.estate_id and sr.user_id = s.user_id and sr.role = 'security'
  ), candidates as (
    select d.user_id from on_duty d where p_stage = 'initial'
    union
    select s.user_id from staff s join event e on e.estate_id = s.estate_id
    where p_stage = 'initial' and (
      (s.role = 'ketua_rt' and s.rt_id = e.rt_id) or
      (s.role in ('security','koordinator_security') and not exists (select 1 from on_duty))
    )
    union
    -- Whole estate: verified residents of every block ...
    select r.user_id
    from event e
    join public.households h on h.estate_id = e.estate_id and h.status = 'verified'
    join public.residents r on r.estate_id = e.estate_id and r.household_id = h.id and r.is_active
    join public.profiles p on p.estate_id = e.estate_id and p.id = r.user_id and p.anonymized_at is null
    where p_stage = 'neighbors' and r.user_id <> e.triggered_by
    union
    -- ... and every staff account (guards, coordinators, RT/RW chairs, treasurer, secretary, admins).
    select s.user_id from staff s join event e on e.estate_id = s.estate_id
    where p_stage = 'neighbors' and s.user_id <> e.triggered_by
    union
    select s.user_id from staff s
    where p_stage = 'escalation' and s.role in ('security','koordinator_security','ketua_rw','super_admin')
  )
  select coalesce(array_agg(c.user_id order by c.user_id), '{}'::uuid[]) from candidates c
  where not exists (
    select 1 from public.panic_recipients r
    join event e on e.estate_id = r.estate_id and e.id = r.panic_event_id
    where r.user_id = c.user_id
  )
$$;
