import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { fetchAccessToken, parseServiceAccount, sendFcmMessage } from '../_shared/fcm.ts';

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

  const serviceAccount = parseServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT_JSON'));
  let accessToken: string | null = null;
  let tokenError: string | null = null;
  if (serviceAccount && (pending?.length ?? 0) > 0) {
    try {
      accessToken = await fetchAccessToken(serviceAccount);
    } catch (err) {
      tokenError = err instanceof Error ? err.message : 'fcm.token_failed';
    }
  }
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const notif of pending ?? []) {
    const { data: tokens } = await admin
      .from('device_tokens')
      .select('id, token, platform')
      .eq('user_id', notif.user_id)
      .is('disabled_at', null);

    if (!tokens?.length || !serviceAccount || !accessToken) {
      skipped += 1;
      await admin
        .from('notifications')
        .update({
          push_sent_at: new Date().toISOString(),
          push_error: !tokens?.length
            ? 'no_device_tokens'
            : !serviceAccount
              ? 'fcm_not_configured'
              : (tokenError ?? 'fcm_auth_failed'),
        })
        .eq('id', notif.id);
      continue;
    }

    let delivered = 0;
    let lastError: string | null = null;
    for (const device of tokens) {
      const result = await sendFcmMessage(serviceAccount, accessToken, {
        token: device.token,
        title: notif.title,
        body: notif.body,
        link: notif.link,
        notificationId: notif.id,
        category: notif.category,
        priority: notif.priority,
      });
      if (result.ok) {
        delivered += 1;
      } else {
        lastError = result.error;
        if (result.invalidToken) {
          await admin
            .from('device_tokens')
            .update({ disabled_at: new Date().toISOString() })
            .eq('id', device.id);
        }
      }
    }
    sent += delivered;
    if (delivered === 0) failed += 1;
    await admin
      .from('notifications')
      .update({
        push_sent_at: new Date().toISOString(),
        push_error: delivered > 0 ? null : lastError,
      })
      .eq('id', notif.id);
  }

  return jsonResponse({ processed: pending?.length ?? 0, sent, skipped, failed });
});
