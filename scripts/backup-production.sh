#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${BACKUP_RUN_ID:?Set a unique backup run ID.}"
: "${BACKUP_GPG_PUBLIC_KEY:?Supply the recovery public key.}"
: "${BACKUP_GPG_RECIPIENT:?Supply the recovery key fingerprint.}"
: "${BACKUP_RCLONE_CONFIG:?Supply the Storage and backup remote configuration.}"

if [[ ! "$BACKUP_RUN_ID" =~ ^[0-9]+-[0-9]+$ ||
      ! "$BACKUP_GPG_RECIPIENT" =~ ^[[:xdigit:]]{40}$ ]]; then
  printf '%s\n' 'Invalid backup run ID or OpenPGP fingerprint.' >&2
  exit 1
fi

backup_dir="$(mktemp -d)"
trap 'rm -rf -- "$backup_dir"' EXIT
export GNUPGHOME="$backup_dir/gnupg"
mkdir -m 700 "$GNUPGHOME"
printf '%s\n' "$BACKUP_RCLONE_CONFIG" > "$backup_dir/rclone.conf"
printf '%s\n' "$BACKUP_GPG_PUBLIC_KEY" | gpg --batch --quiet --import
unset BACKUP_RCLONE_CONFIG BACKUP_GPG_PUBLIC_KEY

rclone_backup() {
  rclone --config "$backup_dir/rclone.conf" "$@"
}

if ! rclone_backup config dump | jq -e '
  .supabase and .database_backup and
  .storage_backup.type == "crypt" and
  (.storage_backup.password // "" | length > 0)
' >/dev/null; then
  printf '%s\n' 'Configure the Supabase source, database destination, and encrypted Storage destination.' >&2
  exit 1
fi

snapshot="$(date -u +%F)-$BACKUP_RUN_ID"
archive="$backup_dir/database.dump.gpg"
pg_dump --format=custom --data-only --no-password --strict-names \
  --table='public.*' --table='private.*' \
  --table=auth.users --table=auth.identities --table=auth.mfa_factors \
  --exclude-table=private.staff_invites_pending \
  --exclude-table=private.rate_limits --exclude-table=private.idempotency_keys \
  | gpg --batch --quiet --trust-model always --encrypt \
    --recipient "$BACKUP_GPG_RECIPIENT" --output "$archive"
test -s "$archive"

for bucket in payment-proofs documents announcement-files; do
  rclone_backup copy --immutable "supabase:$bucket" "storage_backup:$snapshot/$bucket"
done

# Publish the database archive last so its presence marks a complete run.
rclone_backup copyto --immutable "$archive" "database_backup:$snapshot/database.dump.gpg"
printf 'Backup complete: %s\n' "$snapshot"
