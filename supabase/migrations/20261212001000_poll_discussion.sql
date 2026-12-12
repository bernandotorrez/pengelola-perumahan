create or replace function private.poll_can_read(p_estate uuid, p_author uuid, p_status public.poll_status, p_audience uuid[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(p_estate = private.estate_id(), false) and auth.uid() is not null and (
    coalesce(p_author = auth.uid(), false) or (private.is_board() and private.aal2())
    or (p_status <> 'draft' and (cardinality(p_audience) = 0 or exists (
      select 1 from public.units u where u.estate_id = p_estate
        and u.id = any(private.my_unit_ids()) and u.rt_id = any(p_audience)
    )))
  )
$$;

create table public.poll_comments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  poll_id uuid not null references public.polls(id),
  parent_id uuid references public.poll_comments(id),
  author_id uuid not null references auth.users(id),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  is_hidden boolean not null default false,
  hidden_by uuid references auth.users(id),
  hidden_reason text,
  flag_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index poll_comments_poll_idx on public.poll_comments (estate_id,poll_id,created_at,id);
create index poll_comments_parent_idx on public.poll_comments (parent_id) where parent_id is not null;
create index poll_comments_author_idx on public.poll_comments (author_id);

create table public.poll_comment_flags (
  comment_id uuid not null references public.poll_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  estate_id uuid not null references public.estates(id),
  created_at timestamptz not null default now(),
  primary key (comment_id,user_id)
);
create index poll_comment_flags_user_idx on public.poll_comment_flags (user_id);

create function private.can_moderate_polls()
returns boolean
language sql stable
set search_path = ''
as $$
  select private.aal2() and (private.has_role_fresh('super_admin')
    or private.has_role_fresh('ketua_rw') or private.has_role_fresh('sekretaris'))
$$;

create function private.can_discuss_poll(p_poll public.polls)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_poll.estate_id = private.estate_id() and p_poll.status in ('open','closed') and exists (
    select 1 from public.poll_eligible_units u
    where u.estate_id = p_poll.estate_id and u.poll_id = p_poll.id and u.unit_id = any(private.my_unit_ids())
  )
$$;

alter table public.poll_comments enable row level security;
alter table public.poll_comment_flags enable row level security;
revoke all on public.poll_comments, public.poll_comment_flags from public, anon, authenticated;
grant select (id, estate_id, poll_id, parent_id, author_id, body, is_hidden, created_at)
  on public.poll_comments to authenticated;
grant select (comment_id, user_id, estate_id, created_at) on public.poll_comment_flags to authenticated;
create policy poll_comments_read on public.poll_comments for select to authenticated
  using (estate_id = (select private.estate_id()) and exists (
    select 1 from public.polls p where p.estate_id = poll_comments.estate_id and p.id = poll_comments.poll_id
  ) and (not is_hidden or author_id = (select auth.uid()) or ((select private.aal2()) and (select private.is_board()))));
create policy poll_comment_flags_read_self on public.poll_comment_flags for select to authenticated
  using (estate_id = (select private.estate_id()) and user_id = (select auth.uid()));

create function public.list_poll_comments(p_poll_id uuid, p_after timestamptz default null, p_after_id uuid default null)
returns table (id uuid, parent_id uuid, body text, author_name text, block_code text,
  created_at timestamptz, hidden boolean, flagged boolean, can_edit boolean, can_flag boolean, can_moderate boolean)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.parent_id, c.body, coalesce(profile.full_name, 'Warga'), residence.block_code,
    c.created_at, c.is_hidden, coalesce(f.user_id is not null, false),
    not c.is_hidden and c.author_id = auth.uid() and c.created_at > now() - interval '5 minutes',
    not c.is_hidden and c.author_id <> auth.uid() and private.can_discuss_poll(p),
    private.can_moderate_polls()
  from public.polls p join public.poll_comments c on c.estate_id = p.estate_id and c.poll_id = p.id
  left join public.profiles profile on profile.estate_id = p.estate_id and profile.id = c.author_id
  left join public.poll_comment_flags f on f.estate_id = p.estate_id and f.comment_id = c.id and f.user_id = auth.uid()
  left join lateral (
    select b.code as block_code from public.residents r
    join public.households h on h.estate_id = r.estate_id and h.id = r.household_id and h.status = 'verified'
    join public.units u on u.id = h.unit_id and u.estate_id = p.estate_id
    join public.blocks b on b.id = u.block_id and b.estate_id = p.estate_id
    where r.estate_id = p.estate_id and r.user_id = c.author_id and r.is_active
    order by h.verified_at desc nulls last, u.id limit 1
  ) residence on true
  where p.estate_id = (select private.estate_id()) and p.id = p_poll_id
    and private.poll_can_read(p.estate_id, p.created_by, p.status, p.audience_rt_ids)
    and (not c.is_hidden or c.author_id = auth.uid() or (private.aal2() and private.is_board()))
    and (p_after is null or (c.created_at,c.id) > (p_after,p_after_id))
  order by c.created_at,c.id limit 51
$$;

create function public.add_poll_comment(p_poll_id uuid, p_body text, p_parent_id uuid default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_poll public.polls%rowtype;
  v_id uuid;
begin
  select * into v_poll from public.polls where estate_id = private.estate_id() and id = p_poll_id;
  if not found or not private.can_discuss_poll(v_poll) then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 1000 then raise exception 'voting.invalid_comment'; end if;
  if p_parent_id is not null and not exists (
    select 1 from public.poll_comments where estate_id = v_poll.estate_id and poll_id = p_poll_id
      and id = p_parent_id and parent_id is null and not is_hidden
  ) then raise exception 'voting.invalid_reply'; end if;

  insert into public.poll_comments (estate_id,poll_id,parent_id,author_id,body)
    values (v_poll.estate_id,p_poll_id,p_parent_id,auth.uid(),btrim(p_body)) returning id into v_id;
  return v_id;
end;
$$;

create function public.edit_poll_comment(p_comment_id uuid, p_body text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_body is null or char_length(btrim(p_body)) not between 1 and 1000 then raise exception 'voting.invalid_comment'; end if;
  update public.poll_comments c set body = btrim(p_body)
    where c.estate_id = private.estate_id() and c.id = p_comment_id and c.author_id = auth.uid()
      and not c.is_hidden and c.created_at > now() - interval '5 minutes'
      and exists (select 1 from public.polls p where p.estate_id = c.estate_id and p.id = c.poll_id and private.can_discuss_poll(p));
  if not found then raise exception 'voting.cannot_edit_comment'; end if;
end;
$$;

create function public.flag_poll_comment(p_comment_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_comment public.poll_comments%rowtype;
  v_poll public.polls%rowtype;
begin
  select * into v_comment from public.poll_comments
    where estate_id = v_estate and id = p_comment_id for update;
  if not found or v_comment.author_id = auth.uid() then raise exception 'common.forbidden' using errcode = '42501'; end if;
  select * into v_poll from public.polls where estate_id = v_estate and id = v_comment.poll_id;
  if not found or not private.can_discuss_poll(v_poll) then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if v_comment.is_hidden then return; end if;

  insert into public.poll_comment_flags (estate_id,comment_id,user_id)
    values (v_estate,p_comment_id,auth.uid()) on conflict do nothing;
  if found then
    update public.poll_comments set flag_count = flag_count + 1, is_hidden = flag_count + 1 >= 3
      where estate_id = v_estate and id = p_comment_id;
  end if;
end;
$$;

create function public.hide_poll_comment(p_comment_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.can_moderate_polls() then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then raise exception 'voting.reason_required'; end if;
  update public.poll_comments set is_hidden = true, hidden_by = auth.uid(), hidden_reason = btrim(p_reason)
    where estate_id = private.estate_id() and id = p_comment_id;
  if not found then raise exception 'common.not_found'; end if;
end;
$$;

revoke all on function private.can_moderate_polls(), private.can_discuss_poll(public.polls),
  public.list_poll_comments(uuid, timestamptz, uuid), public.add_poll_comment(uuid, text, uuid),
  public.edit_poll_comment(uuid, text), public.flag_poll_comment(uuid), public.hide_poll_comment(uuid, text)
  from public, anon, authenticated;
grant execute on function public.list_poll_comments(uuid, timestamptz, uuid), public.add_poll_comment(uuid, text, uuid),
  public.edit_poll_comment(uuid, text), public.flag_poll_comment(uuid), public.hide_poll_comment(uuid, text) to authenticated;
