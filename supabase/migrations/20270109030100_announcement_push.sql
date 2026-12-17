-- All publishers, including the scheduler, share one notification per transition to published.
create function private.notify_announcement_published()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.status = 'published' then
    return new;
  end if;

  perform private.notify_users(
    new.estate_id,
    private.resolve_announcement_user_ids(new),
    'announcement',
    new.title,
    left(regexp_replace(new.body_md, '[#*_`>\[\]]', '', 'g'), 140),
    '/info/' || new.id::text,
    jsonb_build_object('announcement_id', new.id),
    case when new.category = 'emergency' then 'high' else 'normal' end,
    true
  );
  return new;
end;
$$;
revoke all on function private.notify_announcement_published() from public, anon, authenticated;

create trigger announcement_published_notify
after insert or update of status on public.announcements
for each row when (new.status = 'published' and (new.expires_at is null or new.expires_at > now()))
execute function private.notify_announcement_published();

create or replace function public.publish_announcement(
  p_id uuid,
  p_publish_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ann public.announcements;
begin
  select * into v_ann from public.announcements where id = p_id for update;
  if v_ann.id is null or v_ann.estate_id <> private.estate_id() then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (
    private.has_any_role(array['super_admin','ketua_rw','sekretaris'])
    or (
      v_ann.author_id = auth.uid()
      and (
        (
          private.has_role_fresh('ketua_rt')
          and v_ann.audience_type = 'rts'
          and v_ann.audience_rt_ids <@ private.rt_scopes()
        )
        or (
          private.has_role_fresh('koordinator_security')
          and v_ann.category = 'security'
        )
      )
    )
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if p_publish_at is not null and p_publish_at > now() then
    update public.announcements
    set status = 'scheduled',
        publish_at = p_publish_at,
        updated_at = now()
    where id = p_id;
    return;
  end if;

  update public.announcements
  set status = 'published',
      published_at = coalesce(published_at, now()),
      updated_at = now()
  where id = p_id;
end;
$$;

create or replace function private.publish_due_announcements()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_ann public.announcements;
  v_count integer := 0;
  v_expired_count integer := 0;
  v_failed integer := 0;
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
    begin
      update public.announcements
      set status = 'published',
          published_at = coalesce(published_at, now()),
          updated_at = now()
      where id = v_ann.id;

      v_count := v_count + 1;
    exception when others then
      v_failed := v_failed + 1;
      perform private.log_estate_job_failure('publish_due_announcements', v_ann.estate_id, sqlerrm);
    end;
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
      status = case when v_failed = 0 then 'success' else 'failed' end,
      rows_affected = v_count + v_expired_count,
      error = case when v_failed > 0 then v_failed || ' announcement(s) failed; see job_runs rows with estate_id' end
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
