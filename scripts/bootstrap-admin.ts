import { spawnSync } from 'node:child_process';

const [estateSlug, adminEmail, extra] = process.argv.slice(2);
if (
  !estateSlug ||
  !adminEmail ||
  extra ||
  !/^[a-z0-9-]{2,40}$/.test(estateSlug) ||
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) ||
  !process.env.PGSERVICE
) {
  console.error(
    'Usage: PGSERVICE=<database-service> node scripts/bootstrap-admin.ts <estate-slug> <confirmed-admin-email>',
  );
  process.exit(1);
}

const sql = String.raw`
begin;
create temp table bootstrap_input on commit drop as
select :'estate_slug'::text as estate_slug, lower(:'admin_email'::text) as admin_email;

do $bootstrap$
declare
  v_estate_id uuid;
  v_user_id uuid;
begin
  select e.id into v_estate_id
    from public.estates e join bootstrap_input input on input.estate_slug = e.slug
    for update of e;
  if not found then
    raise exception 'Estate slug does not exist.';
  end if;

  select u.id into v_user_id
    from auth.users u join bootstrap_input input on input.admin_email = lower(u.email)
    where u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
    for update of u;
  if not found then
    raise exception 'A confirmed, active Auth account is required.';
  end if;

  if exists (
    select 1 from public.user_roles
    where estate_id = v_estate_id and role = 'super_admin' and revoked_at is null and user_id <> v_user_id
  ) then
    raise exception 'The estate already has an Admin Sistem. Use role management for additional accounts.';
  end if;

  update public.profiles set estate_id = v_estate_id
    where id = v_user_id and anonymized_at is null and (estate_id is null or estate_id = v_estate_id);
  if not found then
    raise exception 'The account profile is missing, anonymized, or belongs to another estate.';
  end if;

  insert into public.user_roles (estate_id, user_id, role)
    values (v_estate_id, v_user_id, 'super_admin')
  on conflict do nothing;
end;
$bootstrap$;
commit;
`;

const result = spawnSync(
  'psql',
  [
    '-X',
    '--no-password',
    '--set=ON_ERROR_STOP=1',
    `--set=estate_slug=${estateSlug}`,
    `--set=admin_email=${adminEmail}`,
  ],
  { input: sql, stdio: ['pipe', 'inherit', 'inherit'] },
);

if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
