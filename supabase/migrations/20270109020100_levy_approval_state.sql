-- Read the levy and its pending request in one snapshot, even during final approval.
create function public.list_admin_levies()
returns table (
  id uuid, name text, description text, amount bigint, due_date date, audience_rt_ids uuid[],
  status public.publish_status, approval_level integer, approvers text[]
)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.name, l.description, l.amount, l.due_date, l.audience_rt_ids, l.status,
         coalesce(r.level_done + 1, 0),
         case when r.id is null then '{}'::text[] else array(
           -- Prefer a person's custom title when both it and the underlying role qualify.
           select candidate.label
           from (
             select distinct on (p.id) p.full_name || ' (' ||
               coalesce(er.name, private.role_display(l.estate_id, c.approver_role)) || ')' as label
             from private.approval_chain(l.estate_id, r.subject, r.amount) c
             left join public.estate_roles er
               on er.estate_id = l.estate_id and er.id = c.approver_estate_role_id
             join lateral (
               select ur.user_id from public.user_roles ur
               where ur.estate_id = l.estate_id and ur.role = c.approver_role and ur.revoked_at is null
               union all
               select a.user_id from public.estate_role_assignments a
               where a.estate_id = l.estate_id and a.estate_role_id = c.approver_estate_role_id
             ) holder on true
             join public.profiles p on p.estate_id = l.estate_id and p.id = holder.user_id
             where c.level = r.level_done + 1 and p.anonymized_at is null
               and p.id <> r.requested_by
               and not exists (
                 select 1 from public.approval_steps s
                 where s.estate_id = l.estate_id and s.ref_table = 'levies' and s.ref_id = l.id
                   and s.decision = 'approved' and s.decided_by = p.id
               )
             order by p.id, er.name nulls last
           ) candidate
           order by candidate.label
         ) end
  from public.levies l
  left join public.approval_requests r
    on r.estate_id = l.estate_id and r.ref_table = 'levies' and r.ref_id = l.id
    and r.subject = 'levy_publish' and r.status = 'pending'
  where l.estate_id = (select private.estate_id()) and (select private.is_board())
    and l.status <> 'archived'
  order by l.created_at desc, l.id
$$;

revoke execute on function public.list_admin_levies() from public, anon;
grant execute on function public.list_admin_levies() to authenticated;
