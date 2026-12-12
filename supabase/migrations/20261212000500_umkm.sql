alter table public.units add constraint units_estate_id_id_key unique (estate_id, id);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  owner_id uuid not null references auth.users(id),
  unit_id uuid not null,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  category public.business_category not null,
  description text check (char_length(description) <= 1000),
  logo_path text,
  photo_paths text[] not null default '{}',
  whatsapp text not null check (whatsapp ~ '^62[0-9]{8,13}$'),
  instagram text check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  open_hours text check (char_length(open_hours) <= 200),
  delivers boolean not null default false,
  status public.business_status not null default 'draft',
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  search tsvector generated always as (
    to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, id),
  foreign key (estate_id, unit_id) references public.units(estate_id, id),
  check (cardinality(photo_paths) + case when logo_path is null then 0 else 1 end <= 5),
  check (status <> 'rejected' or char_length(btrim(coalesce(rejection_reason, ''))) between 1 and 500)
);

create table public.business_products (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  business_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  price bigint check (price >= 0),
  price_is_starting boolean not null default false check (not price_is_starting or price is not null),
  photo_path text,
  is_available boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (estate_id, business_id) references public.businesses(estate_id, id) on delete cascade
);

create index businesses_estate_status_cat_idx on public.businesses (estate_id, status, category);
create index businesses_owner_idx on public.businesses (owner_id);
create index businesses_unit_idx on public.businesses (unit_id);
create index businesses_search_idx on public.businesses using gin (search);
create index business_products_business_idx on public.business_products (business_id, sort_order);

create trigger set_updated_at before update on public.businesses
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.business_products
  for each row execute function private.set_updated_at();
create trigger audit_moderation after update of status on public.businesses
  for each row when (old.status is distinct from new.status)
  execute function private.audit_row();

create function private.is_business_resident(p_unit_id uuid default null)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.residents r
    join public.households h on (h.id, h.estate_id) = (r.household_id, r.estate_id)
    join public.profiles p on (p.id, p.estate_id) = (r.user_id, r.estate_id)
    where r.estate_id = (select private.estate_id())
      and r.user_id = (select auth.uid())
      and r.is_active and h.status = 'verified'
      and (p_unit_id is null or h.unit_id = p_unit_id)
  )
$$;

create function private.is_business_moderator()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select private.aal2()) and exists (
    select 1
    from public.user_roles r
    join public.profiles p on (p.id, p.estate_id) = (r.user_id, r.estate_id)
    where r.user_id = (select auth.uid()) and r.estate_id = (select private.estate_id())
      and r.revoked_at is null and r.role in ('sekretaris', 'ketua_rw', 'super_admin')
  )
$$;

create function private.is_business_editable(p_status public.business_status)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_status in ('draft', 'rejected', 'inactive')
$$;

revoke all on function private.is_business_resident(uuid), private.is_business_moderator(),
  private.is_business_editable(public.business_status) from public, anon, authenticated;
grant execute on function private.is_business_resident(uuid), private.is_business_moderator(),
  private.is_business_editable(public.business_status) to authenticated;

alter table public.businesses enable row level security;
alter table public.business_products enable row level security;
revoke all on public.businesses, public.business_products from public, anon, authenticated;
grant select, delete on public.businesses, public.business_products to authenticated;
grant insert (id, estate_id, owner_id, unit_id, name, category, description, logo_path,
  photo_paths, whatsapp, instagram, open_hours, delivers) on public.businesses to authenticated;
grant update (name, category, description, logo_path, photo_paths, whatsapp, instagram,
  open_hours, delivers) on public.businesses to authenticated;
grant insert (id, estate_id, business_id, name, price, price_is_starting, photo_path,
  is_available, sort_order) on public.business_products to authenticated;
grant update (name, price, price_is_starting, photo_path, is_available, sort_order)
  on public.business_products to authenticated;

create policy businesses_select on public.businesses for select to authenticated using (
  estate_id = (select private.estate_id())
  and (
    (select private.is_business_moderator())
    or ((select private.is_business_resident()) and (status = 'active' or owner_id = (select auth.uid())))
  )
);
create policy businesses_insert on public.businesses for insert to authenticated with check (
  estate_id = (select private.estate_id()) and owner_id = (select auth.uid())
  and status in ('draft', 'pending_review') and private.is_business_resident(unit_id)
);
create policy businesses_update on public.businesses for update to authenticated
  using (
    estate_id = (select private.estate_id()) and owner_id = (select auth.uid())
    and (select private.is_business_resident()) and private.is_business_editable(status)
  )
  with check (
    estate_id = (select private.estate_id()) and owner_id = (select auth.uid())
    and (select private.is_business_resident()) and private.is_business_editable(status)
  );
create policy businesses_delete on public.businesses for delete to authenticated using (
  estate_id = (select private.estate_id()) and owner_id = (select auth.uid())
  and (select private.is_business_resident()) and status = 'draft'
);

create policy business_products_select on public.business_products for select to authenticated using (
  estate_id = (select private.estate_id())
  and exists (select 1 from public.businesses b where (b.estate_id, b.id) = (business_products.estate_id, business_id)
    and b.estate_id = (select private.estate_id()))
);
create policy business_products_insert on public.business_products for insert to authenticated with check (
  estate_id = (select private.estate_id()) and (select private.is_business_resident())
  and exists (
    select 1 from public.businesses b where (b.estate_id, b.id) = (business_products.estate_id, business_id)
      and b.owner_id = (select auth.uid()) and private.is_business_editable(b.status)
  )
);
create policy business_products_update on public.business_products for update to authenticated
  using (
    estate_id = (select private.estate_id()) and (select private.is_business_resident())
    and exists (
      select 1 from public.businesses b where (b.estate_id, b.id) = (business_products.estate_id, business_id)
        and b.owner_id = (select auth.uid()) and b.status <> 'pending_review'
    )
  )
  with check (
    estate_id = (select private.estate_id()) and (select private.is_business_resident())
    and exists (
      select 1 from public.businesses b where (b.estate_id, b.id) = (business_products.estate_id, business_id)
        and b.owner_id = (select auth.uid()) and b.status <> 'pending_review'
    )
  );
create policy business_products_delete on public.business_products for delete to authenticated using (
  estate_id = (select private.estate_id()) and (select private.is_business_resident())
  and exists (
    select 1 from public.businesses b where (b.estate_id, b.id) = (business_products.estate_id, business_id)
      and b.owner_id = (select auth.uid()) and private.is_business_editable(b.status)
  )
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create function private.is_business_photo_path(p_name text, p_estate_id uuid, p_business_id uuid)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_name ~ (
    '^' || p_estate_id::text || '/umkm/' || p_business_id::text ||
    '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
  )
$$;

create function private.is_business_photo_attached(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (storage.foldername(p_name))[1] = (select private.estate_id())::text and (
    exists (
      select 1 from public.businesses b
      where b.estate_id = (select private.estate_id()) and b.id::text = (storage.foldername(p_name))[3]
        and (b.logo_path = p_name or p_name = any(b.photo_paths))
    )
    or exists (
      select 1 from public.business_products p
      where p.estate_id = (select private.estate_id()) and p.business_id::text = (storage.foldername(p_name))[3]
        and p.photo_path = p_name
    )
  )
$$;

revoke all on function private.is_business_photo_path(text, uuid, uuid),
  private.is_business_photo_attached(text) from public, anon, authenticated;
grant execute on function private.is_business_photo_path(text, uuid, uuid),
  private.is_business_photo_attached(text) to authenticated;

create policy business_media_select on storage.objects for select to authenticated using (
  bucket_id = 'media' and (storage.foldername(name))[2] = 'umkm'
  and (storage.foldername(name))[1] = (select private.estate_id())::text
  and (
    (owner_id = (select auth.uid())::text and (select private.is_business_resident()))
    or (
      private.is_business_photo_attached(name)
      and exists (
        select 1 from public.businesses b where b.estate_id = (select private.estate_id())
          and b.id::text = (storage.foldername(objects.name))[3]
      )
    )
  )
);

create policy business_media_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'media' and (storage.foldername(name))[2] = 'umkm'
  and (select private.is_business_resident())
  and exists (
    select 1 from public.businesses b where b.estate_id = (select private.estate_id())
      and b.id::text = (storage.foldername(objects.name))[3] and b.owner_id = (select auth.uid())
      and private.is_business_editable(b.status) and private.is_business_photo_path(objects.name, b.estate_id, b.id)
  )
);

create policy business_media_delete on storage.objects for delete to authenticated using (
  bucket_id = 'media' and (storage.foldername(name))[2] = 'umkm'
  and (storage.foldername(name))[1] = (select private.estate_id())::text
  and owner_id = (select auth.uid())::text and (select private.is_business_resident())
  and not private.is_business_photo_attached(name)
);

create function private.validate_business_photo(
  p_name text, p_estate_id uuid, p_business_id uuid, p_owner_id uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(private.is_business_photo_path(p_name, p_estate_id, p_business_id), false) or not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'media' and o.name = p_name and o.owner_id = p_owner_id::text
  ) then
    raise exception using errcode = '23514', message = 'business.invalid_photo';
  end if;
end;
$$;

create function private.validate_business_gallery()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_photo text;
begin
  if new.logo_path is not null and (tg_op = 'INSERT' or new.logo_path is distinct from old.logo_path) then
    perform private.validate_business_photo(new.logo_path, new.estate_id, new.id, new.owner_id);
  end if;
  if tg_op = 'INSERT' or new.photo_paths is distinct from old.photo_paths then
    foreach v_photo in array new.photo_paths loop
      perform private.validate_business_photo(v_photo, new.estate_id, new.id, new.owner_id);
    end loop;
  end if;
  return new;
end;
$$;

create function private.guard_business_product()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_business public.businesses;
  v_estate_id uuid;
  v_business_id uuid;
begin
  if tg_op = 'DELETE' then
    v_estate_id := old.estate_id;
    v_business_id := old.business_id;
  else
    v_estate_id := new.estate_id;
    v_business_id := new.business_id;
  end if;

  -- Serialize stock and moderation changes against the same business row.
  select * into v_business from public.businesses
    where (estate_id, id) = (v_estate_id, v_business_id) for update;

  if not found then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if not private.is_business_editable(v_business.status) then
    if tg_op = 'UPDATE' and v_business.status = 'active' then
      if (new.name, new.price, new.price_is_starting, new.photo_path, new.sort_order)
        is not distinct from (old.name, old.price, old.price_is_starting, old.photo_path, old.sort_order) then
        return new;
      end if;
    end if;
    raise exception 'business.not_editable';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'INSERT' and (
    select count(*) from public.business_products p where (p.estate_id, p.business_id) = (v_estate_id, v_business_id)
  ) >= 30 then
    raise exception 'business.product_limit';
  end if;
  if new.photo_path is not null and (tg_op = 'INSERT' or new.photo_path is distinct from old.photo_path) then
    perform private.validate_business_photo(new.photo_path, v_estate_id, v_business_id, v_business.owner_id);
  end if;
  return new;
end;
$$;

revoke all on function private.validate_business_photo(text, uuid, uuid, uuid),
  private.validate_business_gallery(), private.guard_business_product() from public, anon, authenticated;

create trigger validate_business_gallery before insert or update of logo_path, photo_paths on public.businesses
  for each row execute function private.validate_business_gallery();
create trigger guard_business_product before insert or update or delete on public.business_products
  for each row execute function private.guard_business_product();

create function public.submit_business_for_review(p_business_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_business public.businesses;
begin
  if not private.is_business_resident() then
    raise insufficient_privilege;
  end if;
  select * into v_business from public.businesses where id = p_business_id
    and estate_id = (select private.estate_id()) and owner_id = (select auth.uid()) for update;
  if not found then raise insufficient_privilege; end if;
  if not private.is_business_editable(v_business.status) then
    raise exception 'business.invalid_status';
  end if;

  update public.businesses set status = 'pending_review', rejection_reason = null,
    reviewed_at = null, reviewed_by = null
    where id = p_business_id and estate_id = v_business.estate_id;
end;
$$;

create function public.moderate_business(
  p_business_id uuid, p_decision public.business_status, p_reason text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_business public.businesses;
begin
  if not private.is_business_moderator() then raise insufficient_privilege; end if;
  select * into v_business from public.businesses where id = p_business_id
    and estate_id = (select private.estate_id()) for update;
  if not found then raise insufficient_privilege; end if;
  if v_business.status <> 'pending_review' or p_decision is null or p_decision not in ('active', 'rejected') then
    raise exception 'business.invalid_status';
  end if;
  if p_decision = 'rejected' and char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'business.rejection_required';
  end if;

  update public.businesses set status = p_decision, reviewed_at = now(), reviewed_by = auth.uid(),
    rejection_reason = case when p_decision = 'rejected' then btrim(p_reason) end
    where id = p_business_id and estate_id = v_business.estate_id;
end;
$$;

create function public.set_business_owner_status(p_business_id uuid, p_status public.business_status)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_business public.businesses;
begin
  if not private.is_business_resident() then raise insufficient_privilege; end if;
  select * into v_business from public.businesses where id = p_business_id
    and estate_id = (select private.estate_id()) and owner_id = (select auth.uid()) for update;
  if not found then raise insufficient_privilege; end if;
  if p_status is null or not (
    (p_status = 'draft' and v_business.status in ('active', 'pending_review'))
    or (p_status = 'inactive' and v_business.status = 'active')
  ) then
    raise exception 'business.invalid_status';
  end if;

  update public.businesses set status = p_status
    where id = p_business_id and estate_id = v_business.estate_id;
end;
$$;

revoke all on function public.submit_business_for_review(uuid),
  public.moderate_business(uuid, public.business_status, text),
  public.set_business_owner_status(uuid, public.business_status) from public, anon, authenticated;
grant execute on function public.submit_business_for_review(uuid),
  public.moderate_business(uuid, public.business_status, text),
  public.set_business_owner_status(uuid, public.business_status) to authenticated;
