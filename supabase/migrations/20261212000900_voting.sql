create table public.polls (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  title text not null check (char_length(btrim(title)) between 5 and 160),
  description_md text,
  type public.poll_type not null,
  max_choices smallint not null default 1 check (max_choices between 1 and 10),
  audience_rt_ids uuid[] not null default '{}',
  quorum_percent smallint not null default 50 check (quorum_percent between 0 and 100),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  results_visibility public.results_visibility not null default 'after_close',
  event_id uuid references public.events(id),
  status public.poll_status not null default 'draft',
  auto_open boolean not null default true,
  eligible_unit_count integer,
  voting_right_at_open public.voting_right,
  close_reason text,
  cancel_reason text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closes_at > opens_at),
  check (type = 'multiple_choice' or max_choices = 1)
);
create index polls_estate_status_idx on public.polls (estate_id, status, closes_at);
create index polls_created_by_idx on public.polls (created_by);
create index polls_event_idx on public.polls (event_id) where event_id is not null;
create index polls_auto_open_idx on public.polls (opens_at) where auto_open and status = 'draft';
create trigger set_updated_at before update on public.polls for each row execute function private.set_updated_at();
create trigger audit_poll after insert or update or delete on public.polls for each row execute function private.audit_row();

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  poll_id uuid not null references public.polls(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 200),
  sort_order smallint not null,
  unique (poll_id,id),
  unique (poll_id,sort_order)
);
create table public.poll_eligible_units (
  poll_id uuid not null references public.polls(id) on delete cascade,
  unit_id uuid not null references public.units(id),
  estate_id uuid not null references public.estates(id),
  primary key (poll_id,unit_id)
);
create index poll_eligible_units_unit_idx on public.poll_eligible_units (unit_id);
create table public.poll_voters (
  poll_id uuid not null references public.polls(id),
  unit_id uuid not null references public.units(id),
  estate_id uuid not null references public.estates(id),
  voted_by uuid not null references auth.users(id),
  voted_on date not null default (now() at time zone 'Asia/Jakarta')::date,
  primary key (poll_id,unit_id),
  foreign key (poll_id,unit_id) references public.poll_eligible_units(poll_id,unit_id)
);
create index poll_voters_unit_idx on public.poll_voters (unit_id);
create index poll_voters_voted_by_idx on public.poll_voters (voted_by);
create trigger prevent_delete before delete on public.poll_voters for each row execute function private.prevent_delete();

create table public.poll_ballots (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id),
  option_id uuid not null,
  foreign key (poll_id,option_id) references public.poll_options(poll_id,id)
);
create index poll_ballots_poll_option_idx on public.poll_ballots (poll_id,option_id);
create trigger prevent_delete before delete on public.poll_ballots for each row execute function private.prevent_delete();

create table private.ballot_buffer (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id),
  option_id uuid not null,
  foreign key (poll_id,option_id) references public.poll_options(poll_id,id)
);
create index ballot_buffer_poll_option_idx on private.ballot_buffer (poll_id,option_id);
revoke all on private.ballot_buffer from public, anon, authenticated;

create function private.poll_can_manage(p_audience uuid[])
returns boolean
language sql stable
set search_path = ''
as $$
  select private.aal2() and (
    private.has_role_fresh('super_admin') or private.has_role_fresh('ketua_rw') or private.has_role_fresh('sekretaris')
    or (cardinality(p_audience) > 0 and not exists (
      select 1 from unnest(p_audience) rt_id where not private.is_rt_head_of_fresh(rt_id)
    ))
  )
$$;

create function private.poll_can_read(p_estate uuid, p_author uuid, p_status public.poll_status, p_audience uuid[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_estate = private.estate_id() and auth.uid() is not null and (
    p_author = auth.uid() or (private.is_board() and private.aal2())
    or (p_status <> 'draft' and (cardinality(p_audience) = 0 or exists (
      select 1 from public.units u where u.estate_id = p_estate
        and u.id = any(private.my_unit_ids()) and u.rt_id = any(p_audience)
    )))
  )
$$;

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_eligible_units enable row level security;
alter table public.poll_voters enable row level security;
alter table public.poll_ballots enable row level security;
revoke all on public.polls, public.poll_options, public.poll_eligible_units, public.poll_voters, public.poll_ballots
  from public, anon, authenticated;
grant select on public.polls, public.poll_options, public.poll_eligible_units, public.poll_voters to authenticated;
create policy polls_read on public.polls for select to authenticated
  using (estate_id = (select private.estate_id()) and private.poll_can_read(estate_id, created_by, status, audience_rt_ids));
create policy poll_options_read on public.poll_options for select to authenticated
  using (estate_id = (select private.estate_id()) and exists (
    select 1 from public.polls p where p.estate_id = poll_options.estate_id and p.id = poll_options.poll_id
  ));
create policy poll_eligible_units_read on public.poll_eligible_units for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_board()) and (select private.aal2()));
create policy poll_voters_read on public.poll_voters for select to authenticated
  using (estate_id = (select private.estate_id()) and (
    unit_id = any((select private.my_unit_ids())::uuid[]) or ((select private.is_board()) and (select private.aal2()))
  ));

create function private.poll_representatives(p_estate uuid, p_mode public.voting_right, p_day date)
returns table (unit_id uuid, user_id uuid)
language sql stable security definer
set search_path = ''
as $$
  with linked_owners as (
    select o.unit_id, o.user_id
    from public.unit_owners o join public.profiles p on p.id = o.user_id and p.estate_id = o.estate_id
    where p_mode = 'owner' and o.estate_id = p_estate and p.anonymized_at is null
      and (o.since is null or o.since <= p_day) and (o.until is null or o.until >= p_day)
  ), home_representatives as (
    select h.unit_id, case when p_mode = 'occupant' then coalesce(d.user_id, head.user_id) else head.user_id end as user_id
    from public.households h
    join public.residents head on head.estate_id = h.estate_id and head.household_id = h.id
      and head.id = h.head_resident_id and head.is_active
    left join public.residents d on d.estate_id = h.estate_id and d.household_id = h.id
      and d.id = h.voting_delegate_resident_id and d.is_active and d.birth_date <= (p_day - interval '17 years')::date
    where h.estate_id = p_estate and h.status = 'verified' and (h.move_in_date is null or h.move_in_date <= p_day)
      and (p_mode = 'occupant' or (h.occupancy = 'owner'
        and not exists (select 1 from linked_owners o where o.unit_id = h.unit_id)))
  )
  select o.unit_id, o.user_id from linked_owners o
  union
  select h.unit_id, h.user_id from home_representatives h
    join public.profiles p on p.id = h.user_id and p.estate_id = p_estate and p.anonymized_at is null
$$;

create function public.save_poll(p_id uuid, p_title text, p_type public.poll_type,
  p_opens_at timestamptz, p_closes_at timestamptz, p_options text[], p_description text default null,
  p_max_choices smallint default 1, p_audience_rt_ids uuid[] default '{}', p_quorum_percent smallint default 50,
  p_results_visibility public.results_visibility default 'after_close', p_auto_open boolean default true,
  p_event_id uuid default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_audience uuid[] := coalesce(p_audience_rt_ids, '{}');
  v_existing public.polls%rowtype;
  v_count integer := cardinality(p_options);
begin
  if v_estate is null or not private.poll_can_manage(v_audience) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_id is null or p_title is null or char_length(btrim(p_title)) not between 5 and 160
    or char_length(p_description) > 8000 or p_type is null or p_opens_at is null
    or p_closes_at is null or p_closes_at <= greatest(p_opens_at, now())
    or v_count is null or v_count not between 2 and 10
    or (p_type = 'yes_no' and v_count <> 2)
    or p_max_choices is null or p_max_choices not between 1 and v_count
    or (p_type <> 'multiple_choice' and p_max_choices <> 1)
    or p_quorum_percent is null or p_quorum_percent not between 0 and 100
    or exists (select 1 from unnest(p_options) x where x is null or char_length(btrim(x)) not between 1 and 200)
    or (select count(distinct lower(btrim(x))) from unnest(p_options) x) <> v_count then
    raise exception 'voting.invalid_poll';
  end if;
  if exists (select 1 from unnest(v_audience) target where not exists (
    select 1 from public.rts rt where rt.id = target and rt.estate_id = v_estate
  )) or (p_event_id is not null and not exists (
    select 1 from public.events e where e.id = p_event_id and e.estate_id = v_estate and e.kind = 'board_meeting'
  )) then raise exception 'voting.invalid_audience'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_existing from public.polls where id = p_id and estate_id = v_estate for update;
  if found then
    if v_existing.created_by is distinct from auth.uid() then raise exception 'common.forbidden' using errcode = '42501'; end if;
    if v_existing.status <> 'draft' then raise exception 'voting.draft_required'; end if;
    update public.polls set title = btrim(p_title), description_md = nullif(btrim(p_description), ''), type = p_type,
      max_choices = p_max_choices, audience_rt_ids = v_audience, quorum_percent = p_quorum_percent,
      opens_at = p_opens_at, closes_at = p_closes_at, results_visibility = coalesce(p_results_visibility, 'after_close'),
      auto_open = coalesce(p_auto_open, true), event_id = p_event_id
      where id = p_id and estate_id = v_estate;
    delete from public.poll_options where poll_id = p_id and estate_id = v_estate;
  else
    insert into public.polls (id, estate_id, title, description_md, type, max_choices, audience_rt_ids,
      quorum_percent, opens_at, closes_at, results_visibility, auto_open, event_id)
    values (p_id, v_estate, btrim(p_title), nullif(btrim(p_description), ''), p_type, p_max_choices, v_audience,
      p_quorum_percent, p_opens_at, p_closes_at, coalesce(p_results_visibility, 'after_close'), coalesce(p_auto_open, true), p_event_id);
  end if;
  insert into public.poll_options (estate_id, poll_id, label, sort_order)
    select v_estate, p_id, btrim(value), idx::smallint
    from unnest(p_options) with ordinality opts(value,idx);
  return p_id;
end;
$$;

create function private.notify_poll(p_poll public.polls, p_open boolean, p_at timestamptz)
returns void
language sql security definer
set search_path = ''
as $$
  select private.notify_users(p_poll.estate_id, array(
    select distinct rep.user_id from private.poll_representatives(
      p_poll.estate_id, p_poll.voting_right_at_open, (p_at at time zone 'Asia/Jakarta')::date) rep
    join public.poll_eligible_units eligible on eligible.estate_id = p_poll.estate_id
      and eligible.poll_id = p_poll.id and eligible.unit_id = rep.unit_id
  ), 'poll', (case when p_open then 'Voting dibuka: ' else 'Hasil voting: ' end) || p_poll.title,
    'Buka voting untuk melihat rinciannya.', '/voting/' || p_poll.id, jsonb_build_object('poll_id', p_poll.id))
$$;

create function private.open_poll_at(p_estate uuid, p_id uuid, p_at timestamptz)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_poll public.polls%rowtype;
  v_count integer;
  v_mode public.voting_right;
begin
  select * into v_poll from public.polls where id = p_id and estate_id = p_estate for update;
  if not found or v_poll.status <> 'draft' or p_at < v_poll.opens_at or p_at >= v_poll.closes_at then
    return false;
  end if;
  select voting_right into v_mode from public.estate_settings where estate_id = p_estate;
  v_mode := coalesce(v_mode, 'occupant');
  insert into public.poll_eligible_units (estate_id, poll_id, unit_id)
    select distinct p_estate, p_id, u.id
    from private.poll_representatives(p_estate, v_mode, (p_at at time zone 'Asia/Jakarta')::date) rep
    join public.units u on u.estate_id = p_estate and u.id = rep.unit_id
    where cardinality(v_poll.audience_rt_ids) = 0 or u.rt_id = any(v_poll.audience_rt_ids);
  get diagnostics v_count = row_count;
  update public.polls set status = 'open', eligible_unit_count = v_count, voting_right_at_open = v_mode
    where estate_id = p_estate and id = p_id returning * into v_poll;
  perform private.notify_poll(v_poll, true, p_at);
  return true;
end;
$$;

create function public.open_poll(p_poll_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_poll public.polls%rowtype;
begin
  select * into v_poll from public.polls where estate_id = private.estate_id() and id = p_poll_id;
  if not found or not private.poll_can_manage(v_poll.audience_rt_ids) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.open_poll_at(v_poll.estate_id, v_poll.id, now()) then raise exception 'voting.cannot_open'; end if;
end;
$$;

create function private.close_poll_at(p_estate uuid, p_id uuid, p_reason text, p_at timestamptz)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_poll public.polls%rowtype;
begin
  update public.polls set status = 'closed', close_reason = p_reason
  where estate_id = p_estate and id = p_id and status = 'open'
    and (p_reason is not null or closes_at <= p_at) returning * into v_poll;
  if not found then return false; end if;
  perform private.notify_poll(v_poll, false, p_at);
  return true;
end;
$$;

create function public.close_poll_early(p_poll_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_poll public.polls%rowtype;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_poll from public.polls where estate_id = private.estate_id() and id = p_poll_id;
  if not found or not private.poll_can_manage(v_poll.audience_rt_ids) or not (
    v_poll.created_by is not distinct from auth.uid()
    or private.has_role_fresh('ketua_rw') or private.has_role_fresh('super_admin')
  ) then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if v_reason is null or char_length(v_reason) > 500 then raise exception 'voting.reason_required'; end if;
  if not private.close_poll_at(v_poll.estate_id, p_poll_id, v_reason, now()) then raise exception 'voting.not_open'; end if;
end;
$$;

create function public.cancel_poll(p_poll_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_poll public.polls%rowtype;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_poll from public.polls where estate_id = private.estate_id() and id = p_poll_id for update;
  if not found or not private.poll_can_manage(v_poll.audience_rt_ids) or not (
    v_poll.created_by is not distinct from auth.uid()
    or private.has_role_fresh('ketua_rw') or private.has_role_fresh('super_admin')
  ) then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if v_reason is null or char_length(v_reason) > 500 then raise exception 'voting.reason_required'; end if;
  if v_poll.status not in ('draft','open') then raise exception 'voting.cannot_cancel'; end if;
  update public.polls set status = 'cancelled', cancel_reason = v_reason
    where estate_id = v_poll.estate_id and id = p_poll_id;
end;
$$;

create function public.extend_poll(p_poll_id uuid, p_closes_at timestamptz)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_poll public.polls%rowtype;
begin
  select * into v_poll from public.polls where estate_id = private.estate_id() and id = p_poll_id for update;
  if not found or not private.poll_can_manage(v_poll.audience_rt_ids) or not (
    v_poll.created_by is not distinct from auth.uid()
    or private.has_role_fresh('ketua_rw') or private.has_role_fresh('super_admin')
  ) then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if v_poll.status <> 'open' or v_poll.closes_at <= now() then raise exception 'voting.not_open'; end if;
  if p_closes_at is null or p_closes_at <= v_poll.closes_at then raise exception 'voting.invalid_extension'; end if;
  update public.polls set closes_at = p_closes_at where estate_id = v_poll.estate_id and id = p_poll_id;
end;
$$;

create function private.run_poll_schedule(p_at timestamptz default now())
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_item record;
begin
  for v_item in select estate_id, id, status from public.polls
    where (status = 'draft' and auto_open and opens_at <= p_at and closes_at > p_at)
      or (status = 'open' and closes_at <= p_at)
    order by id for update skip locked
  loop
    if v_item.status = 'draft' then
      perform private.open_poll_at(v_item.estate_id, v_item.id, p_at);
    else
      perform private.close_poll_at(v_item.estate_id, v_item.id, null, p_at);
    end if;
  end loop;
end;
$$;

create function private.flush_ballot_buffer()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with cleared as (delete from private.ballot_buffer returning poll_id, option_id)
  insert into public.poll_ballots (poll_id, option_id)
    select poll_id, option_id from cleared order by random();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function public.cast_vote(p_poll_id uuid, p_option_ids uuid[], p_client_request_id uuid default null)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_user uuid := auth.uid();
  v_poll public.polls%rowtype;
  v_unit uuid;
  v_request uuid;
begin
  select * into v_poll from public.polls where estate_id = v_estate and id = p_poll_id for update;
  if not found or v_user is null then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if p_client_request_id is not null then
    v_request := left(encode(extensions.digest(concat_ws(':', 'cast_vote', v_estate, v_user, p_poll_id, p_client_request_id), 'sha256'), 'hex'), 32)::uuid;
    if exists (select 1 from private.idempotency_keys where key = v_request and user_id = v_user and rpc = 'cast_vote') then
      return true;
    end if;
  end if;
  if v_poll.status <> 'open' or not (now() >= v_poll.opens_at and now() < v_poll.closes_at) then
    raise exception 'voting.not_open';
  end if;
  if p_option_ids is null or cardinality(p_option_ids) not between 1 and v_poll.max_choices
    or (select count(*) from public.poll_options where estate_id = v_estate and poll_id = p_poll_id
      and id = any(p_option_ids)) <> cardinality(p_option_ids)
  then raise exception 'voting.invalid_choices'; end if;

  select rep.unit_id into v_unit
  from private.poll_representatives(v_estate, v_poll.voting_right_at_open, (now() at time zone 'Asia/Jakarta')::date) rep
  join public.poll_eligible_units eu on eu.poll_id = p_poll_id and eu.estate_id = v_estate and eu.unit_id = rep.unit_id
  left join public.poll_voters pv on pv.poll_id = p_poll_id and pv.estate_id = v_estate and pv.unit_id = rep.unit_id
  where rep.user_id = v_user
  order by pv.unit_id is not null, rep.unit_id limit 1;
  if v_unit is null then raise exception 'voting.ineligible'; end if;

  insert into public.poll_voters (estate_id, poll_id, unit_id, voted_by)
    values (v_estate, p_poll_id, v_unit, v_user) on conflict (poll_id, unit_id) do nothing;
  if not found then raise exception 'voting.already_voted'; end if;

  insert into private.ballot_buffer (poll_id, option_id)
    select p_poll_id, opt from unnest(p_option_ids) opt order by random();
  if v_request is not null then
    insert into private.idempotency_keys (key, user_id, rpc, result)
      values (v_request, v_user, 'cast_vote', 'true'::jsonb);
  end if;
  return true;
end;
$$;

create function public.my_vote_status(p_poll_id uuid)
returns table (eligible boolean, has_voted boolean, voted_on date, can_vote boolean, unit_label text)
language sql stable security definer
set search_path = ''
as $$
  select owned.unit_id is not null, owned.voted_on is not null, owned.voted_on,
    coalesce(owned.receives_vote and owned.voted_on is null and p.status = 'open'
      and now() >= p.opens_at and now() < p.closes_at, false), owned.label
  from public.polls p
  left join lateral (
    select eu.unit_id, u.label, pv.voted_on, rep.user_id is not null as receives_vote
    from public.poll_eligible_units eu
    join public.units u on u.estate_id = p.estate_id and u.id = eu.unit_id
    left join private.poll_representatives(p.estate_id, p.voting_right_at_open, (now() at time zone 'Asia/Jakarta')::date) rep
      on rep.unit_id = eu.unit_id and rep.user_id = auth.uid()
    left join public.poll_voters pv on pv.poll_id = p.id and pv.estate_id = p.estate_id and pv.unit_id = eu.unit_id
    where eu.poll_id = p.id and eu.estate_id = p.estate_id
      and (eu.unit_id = any(private.my_unit_ids()) or rep.user_id is not null)
    order by case when rep.user_id is not null and pv.unit_id is null then 0 else 1 end, eu.unit_id
    limit 1
  ) owned on true
  where p.estate_id = (select private.estate_id()) and p.id = p_poll_id
    and private.poll_can_read(p.estate_id, p.created_by, p.status, p.audience_rt_ids)
$$;

create function public.get_poll_results(p_poll_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_poll public.polls%rowtype;
  v_voted integer;
  v_eligible integer;
  v_percent numeric;
  v_options jsonb;
begin
  select * into v_poll from public.polls p where p.id = p_poll_id and p.estate_id = private.estate_id();
  if not found or not private.poll_can_read(v_poll.estate_id, v_poll.created_by, v_poll.status, v_poll.audience_rt_ids) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_poll.status in ('draft','cancelled') then return null; end if;
  select count(*) into v_voted from public.poll_voters where estate_id = v_poll.estate_id and poll_id = p_poll_id;
  v_eligible := coalesce(v_poll.eligible_unit_count, 0);
  v_percent := coalesce(round(100.0 * v_voted / nullif(v_eligible, 0), 1), 0);
  if v_voted >= 3 and (v_poll.status = 'closed' or v_poll.results_visibility = 'live') then
    with counts as (
      select option_id, count(*) votes from (
        select option_id from public.poll_ballots where poll_id = p_poll_id
        union all select option_id from private.ballot_buffer where poll_id = p_poll_id
      ) ballots group by option_id
    )
    select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'votes', coalesce(c.votes, 0),
      'percent', round(100.0 * coalesce(c.votes, 0) / v_voted, 1)) order by o.sort_order)
      into v_options
    from public.poll_options o left join counts c on c.option_id = o.id
    where o.estate_id = v_poll.estate_id and o.poll_id = p_poll_id;
  end if;
  return jsonb_build_object('options', v_options, 'voted_units', v_voted, 'eligible_units', v_eligible,
    'participation_percent', v_percent, 'quorum_met', v_eligible > 0 and (100 * v_voted >= v_poll.quorum_percent * v_eligible));
end;
$$;

revoke all on function private.poll_can_manage(uuid[]), private.poll_can_read(uuid, uuid, public.poll_status, uuid[]),
  private.poll_representatives(uuid, public.voting_right, date), private.notify_poll(public.polls, boolean, timestamptz),
  private.open_poll_at(uuid, uuid, timestamptz), private.close_poll_at(uuid, uuid, text, timestamptz),
  private.run_poll_schedule(timestamptz), private.flush_ballot_buffer(),
  public.save_poll(uuid, text, public.poll_type, timestamptz, timestamptz, text[], text, smallint, uuid[], smallint,
    public.results_visibility, boolean, uuid), public.open_poll(uuid), public.close_poll_early(uuid, text),
  public.cancel_poll(uuid, text), public.extend_poll(uuid, timestamptz), public.cast_vote(uuid, uuid[], uuid),
  public.my_vote_status(uuid), public.get_poll_results(uuid) from public, anon, authenticated;
grant execute on function private.poll_can_read(uuid, uuid, public.poll_status, uuid[]),
  public.save_poll(uuid, text, public.poll_type, timestamptz, timestamptz, text[], text, smallint, uuid[], smallint,
    public.results_visibility, boolean, uuid), public.open_poll(uuid), public.close_poll_early(uuid, text),
  public.cancel_poll(uuid, text), public.extend_poll(uuid, timestamptz), public.cast_vote(uuid, uuid[], uuid),
  public.my_vote_status(uuid), public.get_poll_results(uuid) to authenticated;

select cron.schedule('open_close_polls', '* * * * *', 'select private.run_poll_schedule()')
where exists (select 1 from pg_extension where extname = 'pg_cron');
select cron.schedule('flush_ballot_buffer', '*/10 * * * *', 'select private.flush_ballot_buffer()')
where exists (select 1 from pg_extension where extname = 'pg_cron');
