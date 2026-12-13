import { spawnSync } from 'node:child_process';

// Promotes an existing, confirmed Auth account to platform administrator (D41). Run by the platform owner,
// never by an agent: it needs a PGSERVICE pointing at the target database.
//
//   PGSERVICE=satupagar-prod node scripts/bootstrap-platform-admin.ts <confirmed-email>
//
// The account must be estate-less (no estate on its profile, no estate roles): a platform admin never holds an
// estate role. Use a dedicated mailbox, then enrol a TOTP factor: every platform action needs an aal2 session.
const [adminEmail, extra] = process.argv.slice(2);
if (
  !adminEmail ||
  extra ||
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) ||
  !process.env.PGSERVICE
) {
  console.error(
    'Usage: PGSERVICE=<database-service> node scripts/bootstrap-platform-admin.ts <confirmed-admin-email>',
  );
  process.exit(1);
}

const sql = String.raw`
begin;
create temp table bootstrap_input on commit drop as
select lower(:'admin_email'::text) as admin_email;

do $bootstrap$
declare
  v_user_id uuid;
begin
  select u.id into v_user_id
    from auth.users u join bootstrap_input input on input.admin_email = lower(u.email)
    where u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
    for update of u;
  if not found then
    raise exception 'A confirmed, active Auth account is required.';
  end if;

  if exists (select 1 from public.profiles where id = v_user_id and (estate_id is not null or anonymized_at is not null))
    or exists (select 1 from public.user_roles where user_id = v_user_id and revoked_at is null)
  then
    raise exception 'The account belongs to an estate or is anonymized. Use a dedicated, estate-less account.';
  end if;

  insert into public.platform_admins (user_id) values (v_user_id) on conflict do nothing;
end;
$bootstrap$;
commit;
`;

const result = spawnSync(
  'psql',
  ['-X', '--no-password', '--set=ON_ERROR_STOP=1', `--set=admin_email=${adminEmail}`],
  { input: sql, stdio: ['pipe', 'inherit', 'inherit'] },
);

if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
