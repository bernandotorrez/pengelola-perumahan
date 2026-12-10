-- Migration 002000: Scheduled announcement publishing & expiration cron (docs/07 §4, T1.12)

create or replace function private.publish_due_announcements()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_ann public.announcements;
  v_uids uuid[];
  v_count integer := 0;
  v_expired_count integer := 0;
begin
  insert into public.job_runs (job_name, status)
  values ('publish_due_announcements', 'running')
  returning id into v_run_id;

  for v_ann in
    select *
    from public.announcements
    where status = 'scheduled'
      and publish_at is not null
      and publish_at <= now()
    order by publish_at asc
    for update skip locked
  loop
    update public.announcements
    set status = 'published',
        published_at = coalesce(published_at, now()),
        updated_at = now()
    where id = v_ann.id;

    if v_ann.send_push or v_ann.category = 'emergency' then
      v_uids := private.resolve_announcement_user_ids(v_ann);
      perform private.notify_users(
        v_ann.estate_id,
        v_uids,
        'announcement',
        v_ann.title,
        left(regexp_replace(v_ann.body_md, '[#*_`>\[\]]', '', 'g'), 140),
        '/info/' || v_ann.id::text,
        jsonb_build_object('announcement_id', v_ann.id),
        case when v_ann.category = 'emergency' then 'high' else 'normal' end,
        true
      );
    end if;

    v_count := v_count + 1;
  end loop;

  with archived as (
    update public.announcements
    set status = 'archived',
        is_pinned = false,
        pinned_at = null,
        updated_at = now()
    where status = 'published'
      and expires_at is not null
      and expires_at <= now()
    returning id
  )
  select count(*)::int into v_expired_count from archived;

  update public.job_runs
  set finished_at = now(),
      status = 'success',
      rows_affected = v_count + v_expired_count
  where id = v_run_id;

  return v_count + v_expired_count;
exception when others then
  if v_run_id is not null then
    update public.job_runs
    set finished_at = now(),
        status = 'failed',
        error = sqlerrm
    where id = v_run_id;
  end if;
  raise;
end;
$$;
revoke execute on function private.publish_due_announcements() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule(
      'publish_due_announcements',
      '* * * * *',
      'select private.publish_due_announcements();'
    );
  end if;
end $$;
