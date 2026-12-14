#!/usr/bin/env bash
# Sets the Edge Function secrets that push delivery needs on one hosted Supabase project, and prints the
# matching Vault SQL to paste into that project's SQL Editor (the cron job reads the Vault copy).
#   INTERNAL_FUNCTION_SECRET : fresh random value, so staging and production never share it
#   PUBLIC_BASE_DOMAIN       : base domain of the estate subdomains (same for demo and live)
# FCM_SERVICE_ACCOUNT_JSON is set separately from the Firebase key file. Requires `supabase login`.
#
#   scripts/setup-push-secrets.sh <project-ref> [base-domain]
set -euo pipefail
ref="${1:?usage: scripts/setup-push-secrets.sh <project-ref> [base-domain]}"
domain="${2:-satupagar.web.id}"
secret="$(openssl rand -hex 32)"
cd "$(dirname "$0")/.."
pnpm exec supabase secrets set INTERNAL_FUNCTION_SECRET="$secret" PUBLIC_BASE_DOMAIN="$domain" --remote="$ref" --yes >/dev/null
echo "Edge Function secrets set on $ref (INTERNAL_FUNCTION_SECRET, PUBLIC_BASE_DOMAIN=$domain)."
echo
echo "Paste into Supabase > SQL Editor of project $ref, then Run:"
echo
cat <<SQL
delete from vault.secrets where name in ('supabase_project_url', 'internal_function_secret');
select vault.create_secret('https://$ref.supabase.co', 'supabase_project_url');
select vault.create_secret('$secret', 'internal_function_secret');
SQL
