#!/usr/bin/env bash
set -euo pipefail
umask 077

container="supabase_db_aplikasi_kelola_perumahan"
scratch_db="warga_kir_restore_check_$(date +%s)_$$"
workspace="$(mktemp -d)"
restore_list="/tmp/${scratch_db}.toc"
created_db=false

docker_db() {
  docker exec -i "$container" "$@"
}

cleanup() {
  local failed=0
  if [[ "$created_db" == true ]]; then
    docker_db dropdb -U supabase_admin --if-exists "$scratch_db" || failed=1
  fi
  docker_db rm -f "$restore_list" >/dev/null 2>&1 || failed=1
  rm -rf "$workspace"
  if (( failed )); then
    printf '%s\n' 'Could not clean up all rehearsal files in the container.' >&2
    return 1
  fi
}
trap cleanup EXIT

non_test_accounts="$(docker_db psql -X -U supabase_admin -d postgres -Atc \
  "select count(*) from auth.users where email is null or email not like '%@kir2.test'")"
if [[ "$non_test_accounts" != '0' ]]; then
  printf '%s\n' 'Restore rehearsal requires the synthetic local seed.' >&2
  exit 1
fi

started="$(date +%s)"
docker_db pg_dump -U supabase_admin -d postgres --format=custom \
  --exclude-schema=cron --exclude-schema=net --exclude-schema=vault --exclude-schema=tests \
  --exclude-table-data=auth.sessions --exclude-table-data=auth.mfa_amr_claims \
  --exclude-table-data=auth.refresh_tokens --exclude-table-data=auth.one_time_tokens \
  > "$workspace/restore.dump"

# These runtime extensions belong to the source stack and are managed separately.
docker_db pg_restore --list < "$workspace/restore.dump" \
  | awk '!/EXTENSION .*pg_cron/ && !/EXTENSION .*pg_net/ && !/EXTENSION .*supabase_vault/' \
  > "$workspace/restore.toc"
if ! awk '/TABLE DATA vault secrets/ { found = 1 } END { exit found }' "$workspace/restore.toc"; then
  printf '%s\n' 'Vault secrets must be excluded from the rehearsal archive.' >&2
  exit 1
fi

docker_db createdb -U supabase_admin -T template0 "$scratch_db"
created_db=true
docker_db sh -c 'umask 077; cat > "$1"' sh "$restore_list" < "$workspace/restore.toc"
docker_db pg_restore -U supabase_admin --no-acl --exit-on-error --single-transaction \
  --use-list="$restore_list" -d "$scratch_db" < "$workspace/restore.dump"

read_totals() {
  docker_db psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d "$1" -At -F ' | ' -f - <<'SQL'
select 'Units', count(*) from public.units
union all select 'Households', count(*) from public.households
union all select 'Residents', count(*) from public.residents
union all select 'Bills', count(*) from public.bills
union all select 'Payments', count(*) from public.payments
union all select 'Receipts', count(*) from public.receipts
union all select 'Cash transactions', count(*) from public.cash_transactions
union all select 'Auth users', count(*) from auth.users
union all select 'Storage object metadata', count(*) from storage.objects
union all select 'Public and private RLS policies', count(*) from pg_policies where schemaname in ('public', 'private')
union all select 'Cash balance (Rp)', coalesce(sum(balance), 0) from public.v_cash_balances;
SQL
}

read_totals postgres > "$workspace/source.txt"
read_totals "$scratch_db" > "$workspace/restored.txt"
diff -u "$workspace/source.txt" "$workspace/restored.txt"
cat "$workspace/restored.txt"
printf 'Restore matched the source in %s s.\n' "$(( $(date +%s) - started ))"
