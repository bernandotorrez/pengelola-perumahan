import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { clientIp, parseActivateBody, sha256Hex } from '../_shared/residentRegistration.ts';

// Public endpoint (verify_jwt = false): a resident opens the link their registrar sent over WhatsApp and sets
// their own password (T1.33, D63). The token is in the POST body, never in a URL, and only its hash reaches the
// database. The service role is used here and nowhere else in the registration flow. Nothing is logged.
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'common.method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return jsonResponse({ error: 'resident.activate_failed' }, 500);

  const body = parseActivateBody(await request.json().catch(() => null));
  if (!body) return jsonResponse({ error: 'resident.activation_invalid' }, 400);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const tokenHash = await sha256Hex(body.token);
  const ip = clientIp(request.headers);

  if (body.action === 'check') {
    const { data, error } = await admin.rpc('peek_resident_activation', { p_token_hash: tokenHash, p_ip: ip });
    if (error) return jsonResponse({ error: 'resident.activate_failed' }, 500);
    const status = (data as { status?: string } | null)?.status;
    if (status === 'rate_limited') return jsonResponse({ error: 'common.rate_limited' }, 429);
    return jsonResponse({ valid: status === 'ok' });
  }

  const { data, error } = await admin.rpc('consume_resident_activation', {
    p_token_hash: tokenHash,
    p_consent_version: body.consentVersion,
    p_ip: ip,
  });
  if (error) return jsonResponse({ error: 'resident.activate_failed' }, 500);
  const result = data as { status?: string; user_id?: string; email?: string } | null;
  if (result?.status === 'rate_limited') return jsonResponse({ error: 'common.rate_limited' }, 429);
  if (result?.status !== 'ok' || !result.user_id || !result.email) {
    return jsonResponse({ error: 'resident.activation_invalid' }, 410);
  }

  const { error: passwordError } = await admin.auth.admin.updateUserById(result.user_id, {
    password: body.password,
    email_confirm: true,
  });
  if (passwordError) {
    // Re-open the one-time link so the resident can try another password.
    await admin.rpc('release_resident_activation', { p_token_hash: tokenHash });
    const weak = passwordError.code === 'weak_password' || passwordError.code === 'same_password';
    return jsonResponse({ error: weak ? 'auth.weak_password' : 'resident.activate_failed' }, weak ? 422 : 500);
  }
  return jsonResponse({ email: result.email });
});
