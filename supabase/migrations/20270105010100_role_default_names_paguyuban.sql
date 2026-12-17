-- The head role (enum value ketua_rw, which stays: it is what RLS and the token claims check) reads "Ketua Paguyuban"
-- by default, as every estate here is run by a paguyuban. An estate that set its own name keeps it.

create or replace function private.role_display(p_estate_id uuid, p_role public.app_role)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    nullif(btrim((select s.role_labels ->> p_role::text from public.estate_settings s where s.estate_id = p_estate_id)), ''),
    case p_role
      when 'super_admin' then 'Admin Sistem'
      when 'ketua_rw' then 'Ketua Paguyuban'
      when 'ketua_rt' then 'Ketua RT'
      when 'bendahara' then 'Bendahara'
      when 'sekretaris' then 'Sekretaris'
      when 'koordinator_security' then 'Koordinator Security'
      when 'security' then 'Security'
    end
  )
$$;
