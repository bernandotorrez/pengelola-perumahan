#!/usr/bin/env bash
# Builds the frontend against one hosted Supabase project and uploads dist/ to its Cloudflare Pages project.
# Supabase URL and anon key are taken from the target project (never from .env, which usually points at another one).
# Firebase, Turnstile and Sentry public values come from .env. Requires `supabase login` and `wrangler login`.
#
#   scripts/deploy-frontend.sh staging
#   PROD_REF=<production-project-ref> scripts/deploy-frontend.sh production
set -euo pipefail
target="${1:?usage: scripts/deploy-frontend.sh <staging|production>}"
case "$target" in
  staging)
    ref="hughcgmhkvomtipgwcjj"; pages="satupagar-staging"; app_env="staging" ;;
  production)
    ref="${PROD_REF:?set PROD_REF to the production Supabase project ref}"; pages="satupagar-prod"; app_env="production" ;;
  *) echo "target must be staging or production" >&2; exit 1 ;;
esac
cd "$(dirname "$0")/.."

anon="$(pnpm exec supabase projects api-keys --remote="$ref" --output-format json 2>/dev/null | python3 -c "
import sys, json
t = sys.stdin.read(); d = json.loads(t[t.index('['):t.rindex(']')+1])
print(next(k['api_key'] for k in d if k['name'] == 'anon'))")"
[ -n "$anon" ] || { echo "could not read the anon key of $ref" >&2; exit 1; }

# VITE_BASE_DOMAIN must stay unset: both environments use the default satupagar.web.id.
VITE_APP_ENV="$app_env" VITE_SUPABASE_URL="https://$ref.supabase.co" VITE_SUPABASE_ANON_KEY="$anon" pnpm build

# Refuse to upload a bundle that points at another project or carries a placeholder / local demo key.
bad="$(grep -rlE "ISI_SITE_KEY|eyJpc3MiOiJzdXBhYmFzZS1kZW1v" dist || true)"
[ -z "$bad" ] || { echo "bundle contains a placeholder or local demo key: $bad" >&2; exit 1; }
grep -rq "$ref" dist || { echo "bundle does not reference project $ref" >&2; exit 1; }

pnpm dlx wrangler@4 pages deploy dist --project-name="$pages" --branch=main
