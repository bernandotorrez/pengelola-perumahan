import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse({ valid: false, error: 'common.method_not_allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ valid: false, error: 'common.unknown' }, 500);
  }

  let code = '';
  if (req.method === 'GET') {
    code = new URL(req.url).searchParams.get('code') ?? '';
  } else {
    const body = (await req.json().catch(() => ({}))) as { code?: string };
    code = body.code ?? '';
  }

  const forwarded = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0]?.trim() || null : null;

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin.rpc('verify_receipt_public', {
    p_code: code,
    p_ip: ip,
  });

  if (error) {
    return jsonResponse({ valid: false, error: error.message }, 400);
  }

  const result = data as { status?: string };
  if (result?.status === 'rate_limited') {
    return jsonResponse(result, 429);
  }
  if (result?.status === 'not_found') {
    return jsonResponse(result, 404);
  }

  return jsonResponse(result, 200);
});
