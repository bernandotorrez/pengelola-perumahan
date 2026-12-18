-- Migration 20270111010100: product description for UMKM products (D61, docs/01 BR06.2).
-- The catalog shows each product as a line with photo, name, description and price, like a shop listing.
-- There is still no cart or payment in the app (D26): residents order through the business's WhatsApp.

alter table public.business_products
  add column description text
    check (description is null or char_length(btrim(description)) between 1 and 500);

grant insert (description) on public.business_products to authenticated;
grant update (description) on public.business_products to authenticated;

-- guard_business_product as in 20261212000500_umkm.sql. The only change: the description joins the fields that
-- may not change on an active listing without moderation (only availability may).
create or replace function private.guard_business_product()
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
      if (new.name, new.description, new.price, new.price_is_starting, new.photo_path, new.sort_order)
        is not distinct from (old.name, old.description, old.price, old.price_is_starting, old.photo_path, old.sort_order) then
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
revoke all on function private.guard_business_product() from public, anon, authenticated;
