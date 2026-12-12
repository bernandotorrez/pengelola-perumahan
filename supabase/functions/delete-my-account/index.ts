import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import {
  bearerToken,
  decodeJwtPayload,
  deletedAccountEmail,
  mapAnonymizeError,
  needsMfaStepUp,
  parsePasswordBody,
} from '../_shared/account.ts';

// UU PDP: right to erasure as a soft delete (D31). Order matters: verify identity, anonymise the
// data (also enforces the last-super_admin rule), then ban + rename the auth user. The auth row is
// never deleted because history tables reference it.
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'common.method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return jsonResponse({ error: 'privacy_tools.delete_failed' }, 500);
  }
  const token = bearerToken(request.headers.get('authorization'));
  if (!token) return jsonResponse({ error: 'errors.forbidden' }, 401);

  const password = parsePasswordBody(await request.json().catch(() => null));
  if (!password) return jsonResponse({ error: 'privacy_tools.password_required' }, 400);

  const options = { auth: { autoRefreshToken: false, persistSession: false } };
  const admin = createClient(supabaseUrl, serviceKey, options);

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData.user;
  if (userError || !user?.email) return jsonResponse({ error: 'errors.forbidden' }, 401);

  // Users with MFA must have an aal2 session; others are covered by the password check below.
  const { data: factors, error: factorError } = await admin.auth.admin.mfa.listFactors({
    userId: user.id,
  });
  if (factorError) return jsonResponse({ error: 'privacy_tools.delete_failed' }, 500);
  const verifiedFactors = factors.factors.filter((factor) => factor.status === 'verified').length;
  if (needsMfaStepUp(decodeJwtPayload(token)?.aal, verifiedFactors)) {
    return jsonResponse({ error: 'auth.mfa_required' }, 403);
  }

  // Password re-authentication on a throwaway client; its session is revoked by the global sign-out below.
  const verifier = createClient(supabaseUrl, anonKey, options);
  const { error: passwordError } = await verifier.auth.signInWithPassword({
    email: user.email,
    password,
  });
  if (passwordError) return jsonResponse({ error: 'privacy_tools.wrong_password' }, 401);

  const { error: anonymizeError } = await admin.rpc('anonymize_user_account', {
    p_user_id: user.id,
  });
  if (anonymizeError) {
    const failure = mapAnonymizeError(anonymizeError);
    return jsonResponse({ error: failure.error }, failure.status);
  }

  const { error: signOutError } = await admin.auth.admin.signOut(token, 'global');
  if (signOutError) console.error('delete-my-account: global sign-out failed', signOutError.status);

  const { error: banError } = await admin.auth.admin.updateUserById(user.id, {
    ban_duration: '876000h',
    email: deletedAccountEmail(user.id),
    email_confirm: true,
    password: crypto.randomUUID() + crypto.randomUUID(),
    user_metadata: {},
  });
  // Data is already anonymised; a retry re-runs the idempotent steps and finishes the ban.
  if (banError) return jsonResponse({ error: 'privacy_tools.delete_failed' }, 500);

  return new Response(null, { status: 204, headers: corsHeaders });
});
