import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders } from '../_shared/cors.ts';

const headers = {
  ...corsHeaders,
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json',
};

function respond(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

function trustedClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  const address = forwarded?.split(',').at(-1)?.trim();
  if (!address || !/^[0-9a-f.:]{3,45}$/i.test(address)) return null;

  try {
    const url = new URL(address.includes(':') ? `http://[${address}]` : `http://${address}`);
    return url.hostname.replace(/^\[|\]$/g, '');
  } catch {
    return null;
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'GET') return respond({ status: 'error' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return respond({ status: 'error' }, 500);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc('get_visitor_pass_public', {
    p_token: new URL(request.url).searchParams.get('token'),
    p_ip: trustedClientIp(request),
  });

  if (error || !data) return respond({ status: 'error' }, 500);
  if (data.status === 'rate_limited') return respond(data, 429);
  if (data.status === 'not_found') return respond(data, 404);
  return respond(data);
});
