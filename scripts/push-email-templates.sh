#!/usr/bin/env bash
# Pushes ONLY the four Auth email templates in supabase/templates/ to a hosted Supabase project.
# Nothing else in supabase/config.jsonc is sent (a full `config push` would also send local-dev values such as site_url).
# Requires `supabase login`, and on the free plan a custom SMTP provider (Dashboard > Authentication > SMTP Settings);
# otherwise Supabase answers "Email template modification is not available" and nothing changes.
#
#   scripts/push-email-templates.sh <project-ref>
set -euo pipefail
ref="${1:?usage: scripts/push-email-templates.sh <project-ref>}"
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/supabase/templates"
cp "$root"/supabase/templates/*.html "$work/supabase/templates/"
cat > "$work/supabase/config.jsonc" <<'JSON'
{
  "project_id": "satupagar-templates-only",
  "auth": {
    "email": {
      "template": {
        "invite": { "subject": "Undangan Akun SatuPagar", "content_path": "./supabase/templates/invite.html" },
        "confirmation": { "subject": "Konfirmasi Email SatuPagar", "content_path": "./supabase/templates/confirmation.html" },
        "recovery": { "subject": "Atur Ulang Kata Sandi SatuPagar", "content_path": "./supabase/templates/recovery.html" },
        "magic_link": { "subject": "Tautan Masuk SatuPagar", "content_path": "./supabase/templates/magic_link.html" }
      }
    }
  }
}
JSON
cd "$root"
pnpm exec supabase config push --remote="$ref" --workdir "$work" --yes
