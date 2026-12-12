import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  ATTENDANCE_BUCKET,
  MAX_BATCHES_PER_RUN,
  deletablePaths,
  secretMatches,
} from '../_shared/retention.ts';

// Called daily by pg_cron/pg_net (private.request_attendance_photo_retention) with the internal secret.
// Deletes the Storage objects of attendance photos older than 6 months, then acknowledges the queue.
Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  if (!secretMatches(Deno.env.get('INTERNAL_FUNCTION_SECRET'), request.headers.get('x-internal-secret'))) {
    return Response.json({ error: 'forbidden' }, { status: 403 });
  }
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return Response.json({ error: 'misconfigured' }, { status: 500 });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let removed = 0;
  for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch += 1) {
    const { data, error } = await admin.rpc('list_retired_attendance_photos');
    if (error) return Response.json({ error: 'queue_read_failed', removed }, { status: 502 });
    const paths = deletablePaths(data);
    if (!paths.length) break;

    const { error: deletionError } = await admin.storage.from(ATTENDANCE_BUCKET).remove(paths);
    if (deletionError) return Response.json({ error: 'photo_deletion_failed', removed }, { status: 502 });
    const { error: ackError } = await admin.rpc('finish_retired_attendance_photos', { p_paths: paths });
    if (ackError) return Response.json({ error: 'queue_update_failed', removed }, { status: 502 });
    removed += paths.length;
  }
  return Response.json({ removed });
});
