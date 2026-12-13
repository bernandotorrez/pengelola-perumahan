import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { bearerToken, decodeJwtPayload } from '../_shared/account.ts';
import { mapGrantError, parseInviteAdminBody } from '../_shared/platform.ts';
import { estateLink, isLocalGateway, siteConfig } from '../_shared/site.ts';

// Platform console: invite the FIRST Admin Sistem of an estate (T5.04, D41).
//
// Only a platform admin with an aal2 session may call it. The function never reads residents, finance or any
// other estate data: it needs the estate slug (for the link), whether the estate already has an admin, and
// nothing else. The appointment itself is the RPC platform_grant_first_admin, run as the caller so its own
// platform-admin + aal2 checks and audit row apply; the service role is used only to send the invite.
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'common.method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('authorization');
  const token = bearerToken(authorization);
  if (!authorization || !token) return jsonResponse({ error: 'errors.forbidden' }, 401);
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return jsonResponse({ error: 'platform.invite_failed' }, 500);
  }

  const body = parseInviteAdminBody(await request.json().catch(() => null));
  if (!body) return jsonResponse({ error: 'platform.invalid_invite' }, 400);

  const auth = { autoRefreshToken: false, persistSession: false };
  const caller = createClient(supabaseUrl, anonKey, {
    auth,
    global: { headers: { Authorization: authorization } },
  });

  // 1. Authority, before anything is created. The gateway already verified the JWT signature (verify_jwt), so
  //    the aal claim can be trusted; the RPC at the end checks both again inside the transaction.
  const { data: isPlatformAdmin, error: adminError } = await caller.rpc('is_platform_admin');
  if (adminError?.code === '42501') return jsonResponse({ error: 'errors.forbidden' }, 403);
  if (adminError) return jsonResponse({ error: 'platform.invite_failed' }, 500);
  if (isPlatformAdmin !== true) return jsonResponse({ error: 'errors.forbidden' }, 403);
  if (decodeJwtPayload(token)?.aal !== 'aal2') {
    return jsonResponse({ error: 'auth.mfa_required' }, 403);
  }

  // 2. The estate: slug for the link, and refuse early when it already has an admin.
  const admin = createClient(supabaseUrl, serviceKey, { auth });
  const { data: estate, error: estateError } = await admin
    .from('estates')
    .select('slug')
    .eq('id', body.estateId)
    .maybeSingle();
  if (estateError) return jsonResponse({ error: 'platform.invite_failed' }, 500);
  if (!estate) return jsonResponse({ error: 'common.not_found' }, 404);

  const { count: existingAdmins, error: countError } = await admin
    .from('user_roles')
    .select('id', { count: 'exact', head: true })
    .eq('estate_id', body.estateId)
    .eq('role', 'super_admin')
    .is('revoked_at', null);
  if (countError) return jsonResponse({ error: 'platform.invite_failed' }, 500);
  if ((existingAdmins ?? 0) > 0) return jsonResponse({ error: 'platform.estate_has_admin' }, 409);

  const config = siteConfig((name) => Deno.env.get(name), { local: isLocalGateway(supabaseUrl) });
  const redirectTo = estateLink(estate.slug, '/atur-sandi', config);
  if (!redirectTo) return jsonResponse({ error: 'platform.invite_failed' }, 500);

  // 3. Create (invite) the account. An existing account is reused so a failed attempt can simply be repeated;
  //    the RPC refuses accounts that already belong to another estate.
  let userId: string;
  let invited = true;
  const { data: invite, error: inviteError } = await admin.auth.admin.inviteUserByEmail(body.email, {
    redirectTo,
    data: { full_name: body.fullName },
  });
  if (inviteError?.code === 'email_exists') {
    const { data: existingId, error: findError } = await admin.rpc('platform_find_user_by_email', {
      p_email: body.email,
    });
    if (findError || typeof existingId !== 'string') {
      return jsonResponse({ error: 'platform.email_exists' }, 409);
    }
    userId = existingId;
    invited = false;
  } else if (inviteError || !invite.user) {
    return jsonResponse({ error: 'platform.invite_failed' }, 500);
  } else {
    userId = invite.user.id;
  }

  // 4. Appoint the first admin as the caller (platform admin + aal2 + audit are enforced in the RPC).
  const { error: grantError } = await caller.rpc('platform_grant_first_admin', {
    p_estate_id: body.estateId,
    p_user_id: userId,
  });
  if (grantError) {
    const failure = mapGrantError(grantError);
    return jsonResponse({ error: failure.error }, failure.status);
  }
  return jsonResponse({ user_id: userId, invited });
});
