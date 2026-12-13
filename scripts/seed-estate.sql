-- Seeds one estate and everything a fresh estate needs (settings, system cash categories, default document
-- folders). Idempotent. The defaults live in private.seed_estate_defaults(), shared with the platform console
-- RPC platform_create_estate, so both paths always create identical estates.
--
--   PGSERVICE=<service> psql -X -v estate_name='Perumahan KIR 2' -v estate_slug=kir2 -v estate_short_code=KIR2 \
--     -f scripts/seed-estate.sql
--
-- Prefer the platform console (or platform_create_estate) for additional estates; this script remains for the
-- very first estate and for environments without a platform admin yet.
\set ON_ERROR_STOP on
begin;

insert into public.estates (name, slug, short_code)
values (:'estate_name', :'estate_slug', :'estate_short_code')
on conflict (slug) do nothing;

select id as estate_id
from public.estates
where slug = :'estate_slug' and short_code = :'estate_short_code'
for update
\gset

select private.seed_estate_defaults(:'estate_id'::uuid);

commit;
