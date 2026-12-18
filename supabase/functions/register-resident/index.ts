import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { bearerToken, decodeJwtPayload } from '../_shared/account.ts';
import {
  mapRegistrationError,
  parseRegisterBody,
  throwawayPassword,
} from '../_shared/residentRegistration.ts';

// A board member registers a resident account (T1.33, D63).
//
// The caller never chooses a password. The account is created with a throw-away password nobody knows, and the
// activation token returned here lets the resident set their own. Both RPCs run as the caller so their role,
// RT-scope and aal2 checks and the audit row apply; the service role is used only to create (or, when the second
// RPC fails, remove) the auth user. Nothing about the request or the token is ever logged.
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'common.method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('authorization');
  const jwt = bearerToken(authorization);
  if (!authorization || !jwt) return jsonResponse({ error: 'errors.forbidden' }, 401);
  if (!supabaseUrl || !anonKey || !serviceKey) return jsonResponse({ error: 'resident.register_failed' }, 500);

  const body = parseRegisterBody(await request.json().catch(() => null));
  if (!body) return jsonResponse({ error: 'resident.invalid_registration' }, 400);
  // The gateway verified the signature (verify_jwt); the RPCs check aal2 again inside the transaction.
  if (decodeJwtPayload(jwt)?.aal !== 'aal2') return jsonResponse({ error: 'auth.mfa_required' }, 403);

  const auth = { autoRefreshToken: false, persistSession: false };
  const caller = createClient(supabaseUrl, anonKey, {
    auth,
    global: { headers: { Authorization: authorization } },
  });

  const { data: nonce, error: prepareError } = await caller.rpc('prepare_resident_registration', {
    p_unit_id: body.unitId,
    p_email: body.email,
    p_full_name: body.fullName,
    p_phone: body.phone,
    p_occupancy: body.occupancy,
  });
  if (prepareError || typeof nonce !== 'string') {
    const failure = mapRegistrationError(prepareError ?? {});
    return jsonResponse({ error: failure.error }, failure.status);
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth });
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: body.email,
    password: throwawayPassword(),
    email_confirm: true,
    user_metadata: { full_name: body.fullName, resident_registration_nonce: nonce },
  });
  if (createError?.code === 'email_exists') return jsonResponse({ error: 'resident.email_exists' }, 409);
  if (createError || !created.user) return jsonResponse({ error: 'resident.register_failed' }, 500);

  const { data: issued, error: finishError } = await caller.rpc('finish_resident_registration', {
    p_nonce: nonce,
    p_user_id: created.user.id,
  });
  const result = issued as { token?: unknown; expires_at?: unknown; user_id?: unknown } | null;
  if (finishError || typeof result?.token !== 'string' || typeof result.expires_at !== 'string') {
    // Nothing was committed for this account, so remove the half-created auth user.
    await admin.auth.admin.deleteUser(created.user.id);
    const failure = mapRegistrationError(finishError ?? {});
    return jsonResponse({ error: failure.error }, failure.status);
  }
  return jsonResponse({ user_id: created.user.id, token: result.token, expires_at: result.expires_at });
});
