import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { exportFileName } from '../_shared/account.ts';

// UU PDP: data subject access/portability. All collection happens in public.export_my_data()
// under the caller's own identity; this function only streams the JSON back as a file.
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST' && request.method !== 'GET') {
    return jsonResponse({ error: 'common.method_not_allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authorization = request.headers.get('authorization');
  if (!authorization) return jsonResponse({ error: 'errors.forbidden' }, 401);
  if (!supabaseUrl || !anonKey) return jsonResponse({ error: 'server.misconfigured' }, 500);

  const caller = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data, error } = await caller.rpc('export_my_data');
  if (error) {
    if (error.code === '42501') return jsonResponse({ error: 'errors.forbidden' }, 401);
    if (error.message === 'common.not_found') return jsonResponse({ error: 'common.not_found' }, 404);
    return jsonResponse({ error: 'privacy_tools.export_failed' }, 500);
  }

  return new Response(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      ...corsHeaders,
      'Access-Control-Expose-Headers': 'Content-Disposition',
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${exportFileName(new Date())}"`,
      'Cache-Control': 'no-store',
    },
  });
});
