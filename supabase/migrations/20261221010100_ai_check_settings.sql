-- Migration 20261221010100: AI payment proof check settings, results table and Vault key storage
-- (docs/superpowers/specs/2026-12-16-cek-bukti-transfer-ai-design.md §4, §6)

create table public.ai_check_settings (
  estate_id uuid primary key references public.estates(id),
  enabled boolean not null default false,
  model text not null default 'gemini/gemini-3.1-flash-lite' check (char_length(model) between 1 and 100),
  key_hint text,                                -- last four characters of the key; the key itself lives in the Vault
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table public.ai_check_settings enable row level security;
revoke all on table public.ai_check_settings from anon, authenticated;
grant select on table public.ai_check_settings to authenticated;

create table public.payment_proof_checks (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  payment_id uuid not null unique references public.payments(id),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'valid', 'review', 'failed', 'skipped')),
  attempts smallint not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  reason text,
  result jsonb,
  model text,
  usage jsonb,
  checked_at timestamptz,
  created_at timestamptz not null default now()
);
create index payment_proof_checks_estate_idx on public.payment_proof_checks (estate_id);
create index payment_proof_checks_due_idx on public.payment_proof_checks (status, next_attempt_at)
  where status in ('queued', 'running');
alter table public.payment_proof_checks enable row level security;
revoke all on table public.payment_proof_checks from anon, authenticated;
grant select on table public.payment_proof_checks to authenticated;

create policy ai_check_settings_select on public.ai_check_settings
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_any_role(array['super_admin']))
  );

create policy payment_proof_checks_select on public.payment_proof_checks
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_any_role(array['bendahara','ketua_rw','super_admin']))
  );

create trigger audit after insert or update on public.ai_check_settings for each row execute function private.audit_row();
-- No audit trigger on payment_proof_checks: its rows hold what the AI read (names, account numbers) and
-- every queue step would copy them into audit_logs. The table itself is the record.
create trigger prevent_delete before delete on public.payment_proof_checks for each row execute function private.prevent_delete();

-- The API key sits in the Vault under one name per estate; only trusted server code reads it.
create or replace function private.ai_check_api_key(p_estate_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret
  from vault.decrypted_secrets
  where name = 'sumopod_api_key:' || p_estate_id::text;
$$;
revoke all on function private.ai_check_api_key(uuid) from public, anon, authenticated;

create or replace function public.get_ai_check_settings()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_row public.ai_check_settings;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.has_role_fresh('super_admin') then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_row from public.ai_check_settings where estate_id = v_estate_id;

  return jsonb_build_object(
    'enabled', coalesce(v_row.enabled, false),
    'model', coalesce(v_row.model, 'gemini/gemini-3.1-flash-lite'),
    'key_hint', v_row.key_hint,
    'has_key', private.ai_check_api_key(v_estate_id) is not null
  );
end;
$$;
revoke execute on function public.get_ai_check_settings() from public, anon;
grant execute on function public.get_ai_check_settings() to authenticated;

create or replace function public.set_ai_check_settings(
  p_enabled boolean,
  p_model text,
  p_api_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_model text := btrim(coalesce(p_model, ''));
  v_key text := case when p_api_key is null then null else btrim(p_api_key) end;
  v_name text;
  v_secret_id uuid;
  v_has_key boolean;
  v_hint text;
  v_enabled boolean := coalesce(p_enabled, false);
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if not private.has_role_fresh('super_admin') then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if char_length(v_model) not between 1 and 100 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  v_name := 'sumopod_api_key:' || v_estate_id::text;
  select id into v_secret_id from vault.secrets where name = v_name;

  if v_key is null then
    -- Key unchanged
    v_has_key := v_secret_id is not null;
    select key_hint into v_hint from public.ai_check_settings where estate_id = v_estate_id;
  elsif v_key = '' then
    -- Remove the key; the feature cannot stay on without it
    delete from vault.secrets where name = v_name;
    v_has_key := false;
    v_hint := null;
    v_enabled := false;
  else
    if char_length(v_key) not between 8 and 300 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    if v_secret_id is null then
      perform vault.create_secret(v_key, v_name, 'ai.sumopod.com API key');
    else
      perform vault.update_secret(v_secret_id, v_key);
    end if;
    v_has_key := true;
    v_hint := right(v_key, 4);
  end if;

  if v_enabled and not v_has_key then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  insert into public.ai_check_settings (estate_id, enabled, model, key_hint, updated_at, updated_by)
  values (v_estate_id, v_enabled, v_model, v_hint, now(), auth.uid())
  on conflict (estate_id) do update
    set enabled = excluded.enabled,
        model = excluded.model,
        key_hint = excluded.key_hint,
        updated_at = now(),
        updated_by = auth.uid();
end;
$$;
revoke execute on function public.set_ai_check_settings(boolean, text, text) from public, anon;
grant execute on function public.set_ai_check_settings(boolean, text, text) to authenticated;
