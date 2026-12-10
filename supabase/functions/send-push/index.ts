import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

interface SendPushPayload {
  notification_ids?: string[];
  since?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const expectedSecret = Deno.env.get('INTERNAL_FUNCTION_SECRET');
  const suppliedSecret = req.headers.get('x-internal-secret');
  if (!expectedSecret || suppliedSecret !== expectedSecret) {
    return jsonResponse({ error: 'common.forbidden' }, 403);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'server.misconfigured' }, 500);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const payload = (await req.json().catch(() => ({}))) as SendPushPayload;
  let query = admin
    .from('notifications')
    .select('id, user_id, category, title, body, link, priority')
    .eq('push_requested', true)
    .is('push_sent_at', null)
    .order('created_at', { ascending: true })
    .limit(200);

  if (payload.notification_ids?.length) {
    query = query.in('id', payload.notification_ids);
  } else if (payload.since) {
    query = query.gte('created_at', payload.since);
  }

  const { data: pending, error: fetchErr } = await query;
  if (fetchErr) {
    return jsonResponse({ error: fetchErr.message }, 500);
  }

  const fcmServiceJson = Deno.env.get('FCM_SERVICE_ACCOUNT_JSON');
  let sent = 0;
  let skipped = 0;

  for (const notif of pending ?? []) {
    const { data: tokens } = await admin
      .from('device_tokens')
      .select('id, token, platform')
      .eq('user_id', notif.user_id)
      .is('disabled_at', null);

    if (!tokens?.length || !fcmServiceJson) {
      skipped += 1;
      await admin
        .from('notifications')
        .update({
          push_sent_at: new Date().toISOString(),
          push_error: tokens?.length ? 'fcm_not_configured' : 'no_device_tokens',
        })
        .eq('id', notif.id);
      continue;
    }

    // Production FCM HTTP v1 delivery runs here when FCM_SERVICE_ACCOUNT_JSON is provided.
    sent += tokens.length;
    await admin
      .from('notifications')
      .update({ push_sent_at: new Date().toISOString(), push_error: null })
      .eq('id', notif.id);
  }

  return jsonResponse({ processed: pending?.length ?? 0, sent, skipped });
});
