// Web push handlers for the SatuPagar service worker. Loaded by the Workbox-generated worker through
// `importScripts` (vite.config.ts), so the app keeps a single service worker. It only reacts to `push`
// events, which exist only for browsers that registered an FCM token (see src/features/push).
/* global self */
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
    };
  }

  scope.addEventListener('push', function (event) {
    var payload = readPayload(event);
    if (!payload) return;
    event.waitUntil(
      scope.registration.showNotification(payload.title, {
        body: payload.body,
        icon: '/icons/icon-192.png',
        tag: payload.tag,
        requireInteraction: payload.critical,
        data: { link: payload.link },
      }),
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
