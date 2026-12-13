import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { estateLink, isLocalGateway, siteConfig } from '../_shared/site.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'common.method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('authorization');
  if (!authorization) return jsonResponse({ error: 'errors.forbidden' }, 401);
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return jsonResponse({ error: 'roles.invite_failed' }, 500);
  }

  const config = siteConfig((name) => Deno.env.get(name), { local: isLocalGateway(supabaseUrl) });

  const body: unknown = await request.json().catch(() => null);
  if (
    !isRecord(body) ||
    typeof body.email !== 'string' ||
    typeof body.full_name !== 'string' ||
    (body.phone != null && typeof body.phone !== 'string') ||
    !Array.isArray(body.roles)
  ) {
    return jsonResponse({ error: 'roles.invalid_invite' }, 400);
  }

  const email = body.email.trim().toLowerCase();
  const auth = { autoRefreshToken: false, persistSession: false };
  const caller = createClient(supabaseUrl, anonKey, {
    auth,
    global: { headers: { Authorization: authorization } },
  });
  // The invitee joins the inviter's estate, so the link opens on that estate's own subdomain.
  const { data: slug } = await caller.rpc('get_my_estate_slug');
  const redirectTo = typeof slug === 'string' ? estateLink(slug, '/atur-sandi', config) : null;

  const { data: nonce, error } = await caller.rpc('prepare_staff_invite', {
    p_email: email,
    p_full_name: body.full_name,
    p_phone: body.phone ?? null,
    p_roles: body.roles,
  });
  if (error || typeof nonce !== 'string') {
    if (error?.code === '42501') return jsonResponse({ error: 'errors.forbidden' }, 403);
    if (error?.code === '23505') {
      const key =
        error.message === 'roles.invite_pending' ? 'roles.invite_pending' : 'roles.email_exists';
      return jsonResponse({ error: key }, 409);
    }
    if (error?.code?.startsWith('22')) return jsonResponse({ error: 'roles.invalid_invite' }, 400);
    return jsonResponse({ error: 'roles.invite_failed' }, 500);
  }

  if (!redirectTo) return jsonResponse({ error: 'roles.invite_failed' }, 500);

  const admin = createClient(supabaseUrl, serviceKey, { auth });
  const { data, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { staff_invite_nonce: nonce, full_name: body.full_name.trim() },
  });
  if (inviteError?.code === 'email_exists')
    return jsonResponse({ error: 'roles.email_exists' }, 409);
  if (inviteError || !data.user) return jsonResponse({ error: 'roles.invite_failed' }, 500);
  return jsonResponse({ user_id: data.user.id });
});
