import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'common.method_not_allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('authorization');

  if (!supabaseUrl || !anonKey || !authHeader) {
    return jsonResponse({ ok: false, error: 'common.forbidden' }, 401);
  }

  const body = (await req.json().catch(() => ({}))) as { code?: string };
  const forwarded = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0]?.trim() || null : null;

  const client = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await client.rpc('redeem_unit_invite_code', {
    p_code: body.code ?? '',
    p_ip: ip,
  });

  if (error) {
    return jsonResponse({ ok: false, error: error.message }, 400);
  }

  const result = data as { ok?: boolean; error?: string };
  if (!result?.ok) {
    const status = result?.error === 'invite.locked' ? 429 : 400;
    return jsonResponse(result, status);
  }

  return jsonResponse(result, 200);
});
