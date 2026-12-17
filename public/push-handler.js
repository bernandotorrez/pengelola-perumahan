// Web push handlers for the SatuPagar service worker. Loaded by the Workbox-generated worker through
// `importScripts` (vite.config.ts), so the app keeps a single service worker. It only reacts to `push`
// events, which exist only for browsers that registered an FCM token (see src/features/push).
/* global self, MessageChannel, setTimeout */
(function (scope) {
  'use strict';

  function safeLink(value) {
    return typeof value === 'string' && value.charAt(0) === '/' && value.charAt(1) !== '/' ? value : '/notifikasi';
  }

  function readPayload(event) {
    if (!event.data) return null;
    var raw;
    try {
      raw = event.data.json();
    } catch {
      return null;
    }
    if (!raw || typeof raw !== 'object') return null;
    var notification = raw.notification || {};
    var data = raw.data || {};
    var title = notification.title || data.title;
    if (!title) return null;
    return {
      title: String(title),
      body: String(notification.body || data.body || ''),
      link: safeLink(data.link || (raw.fcmOptions && raw.fcmOptions.link)),
      tag: data.notification_id ? String(data.notification_id) : undefined,
      critical: data.priority === 'critical',
      category: data.category,
      urgent: data.priority === 'critical' || data.priority === 'high',
    };
  }

  // Ask just one visible app window. Keep the device alert if audio is locked or the app is stale.
  async function playInApp(payload) {
    if (!['billing', 'announcement', 'approval', 'panic'].includes(payload.category)) return false;
    const windows = await scope.clients.matchAll({ type: 'window' });
    const target = windows.find((client) => client.visibilityState === 'visible' && client.focused);
    if (!target) return false;

    const channel = new MessageChannel();
    const deadline = Date.now() + 300;
    try {
      const response = new Promise((resolve) => {
        channel.port1.onmessage = (event) => resolve(event.data === true);
        setTimeout(() => resolve(false), 300);
      });
      target.postMessage({
        type: 'satupagar-push-sound',
        category: payload.category,
        urgent: payload.urgent,
        deadline,
      }, [channel.port2]);
      return await response;
    } finally {
      channel.port1.close();
    }
  }

  scope.addEventListener('push', function (event) {
    var payload = readPayload(event);
    if (!payload) return;
    event.waitUntil(
      playInApp(payload).catch(() => false).then((played) => scope.registration.showNotification(payload.title, {
        ...(played ? { silent: true } : {}),
        body: payload.body,
        icon: '/icons/icon-192.png',
        tag: payload.tag,
        requireInteraction: payload.critical,
        data: { link: payload.link },
      })),
    );
  });

  scope.addEventListener('notificationclick', function (event) {
    event.notification.close();
    var link = safeLink(event.notification.data && event.notification.data.link);
    event.waitUntil(
      scope.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
        for (var index = 0; index < windows.length; index += 1) {
          var client = windows[index];
          if ('focus' in client) {
            return client.focus().then(function (focused) {
              return focused && 'navigate' in focused ? focused.navigate(link) : undefined;
            });
          }
        }
        return scope.clients.openWindow(link);
      }),
    );
  });
})(self);
