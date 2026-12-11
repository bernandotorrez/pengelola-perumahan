import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  const expectedSecret = Deno.env.get('INTERNAL_FUNCTION_SECRET');
  if (!expectedSecret || request.headers.get('x-internal-secret') !== expectedSecret) {
    return Response.json({ error: 'forbidden' }, { status: 403 });
  }
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return Response.json({ error: 'misconfigured' }, { status: 500 });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let removed = 0;
  for (let batch = 0; batch < 5; batch += 1) {
    const { data, error } = await admin.rpc('list_retired_visitor_photos');
    if (error) return Response.json({ error: 'queue_read_failed', removed }, { status: 502 });
    const paths = (data as { object_path: string }[]).map(({ object_path }) => object_path);
    if (!paths.length) break;

    const { error: deletionError } = await admin.storage.from('security-attendance').remove(paths);
    if (deletionError) return Response.json({ error: 'photo_deletion_failed', removed }, { status: 502 });
    const { error: ackError } = await admin.rpc('finish_retired_visitor_photos', { p_paths: paths });
    if (ackError) return Response.json({ error: 'queue_update_failed', removed }, { status: 502 });
    removed += paths.length;
  }
  return Response.json({ removed });
});
