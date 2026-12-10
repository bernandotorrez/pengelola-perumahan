-- Migration 000900: Allow authenticated users to update non-claim columns on their own profile
grant update (
  full_name,
  phone,
  avatar_path,
  theme,
  text_scale,
  privacy_consent_version,
  privacy_consent_at
) on public.profiles to authenticated;

create policy profiles_update_self on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
