import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (event: Record<string, unknown>) => void;

function loadWorker() {
  const listeners = new Map<string, Listener>();
  const scope = {
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    registration: { showNotification: vi.fn(() => Promise.resolve()) },
    clients: {
      matchAll: vi.fn(() => Promise.resolve([] as unknown[])),
      openWindow: vi.fn(() => Promise.resolve(null)),
    },
  };
  const source = readFileSync(resolve(import.meta.dirname, '../../../public/push-handler.js'), 'utf8');
  new Function('self', source)(scope);
  return { listeners, scope };
}

function pushEvent(payload: unknown) {
  const waits: Promise<unknown>[] = [];
  return {
    event: {
      data: payload === undefined ? null : { json: () => payload },
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
    },
    waits,
  };
}

describe('public/push-handler.js', () => {
  let worker: ReturnType<typeof loadWorker>;
  beforeEach(() => {
    worker = loadWorker();
  });

  it('shows a notification from an FCM payload', async () => {
    const { event, waits } = pushEvent({
      notification: { title: 'Tagihan IPL terbit', body: 'Jatuh tempo tanggal 10' },
      data: { link: '/tagihan', notification_id: 'n-1', priority: 'high' },
    });
    worker.listeners.get('push')?.(event);
    await Promise.all(waits);
    expect(worker.scope.registration.showNotification).toHaveBeenCalledWith('Tagihan IPL terbit', {
      body: 'Jatuh tempo tanggal 10',
      icon: '/icons/icon-192.png',
      tag: 'n-1',
      requireInteraction: false,
      data: { link: '/tagihan' },
    });
  });

  it('supports data-only messages, keeps critical alerts on screen and rejects external links', async () => {
    const { event, waits } = pushEvent({ data: { title: 'DARURAT', body: 'Kebakaran', priority: 'critical', link: 'https://evil.test' } });
    worker.listeners.get('push')?.(event);
    await Promise.all(waits);
    expect(worker.scope.registration.showNotification).toHaveBeenCalledWith(
      'DARURAT',
      expect.objectContaining({ requireInteraction: true, data: { link: '/notifikasi' } }),
    );
  });

  it.each([true, false])('silences system audio only after playback acknowledgement %s', async (played) => {
    const postMessage = vi.fn((_message: unknown, ports: MessagePort[]) => {
      ports[0]?.postMessage(played);
      ports[0]?.close();
    });
    worker.scope.clients.matchAll.mockResolvedValue([
      { visibilityState: 'hidden', focused: false },
      { visibilityState: 'visible', focused: true, postMessage },
    ]);
    const { event, waits } = pushEvent({ data: { title: 'Info', category: 'announcement', priority: 'high' } });
    worker.listeners.get('push')?.(event);
    await Promise.all(waits);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'announcement', urgent: true }), expect.any(Array),
    );
    const options = (worker.scope.registration.showNotification.mock.calls as unknown[][])[0]?.[1];
    if (played) expect(options).toHaveProperty('silent', true);
    else expect(options).not.toHaveProperty('silent');
  });

  it('ignores empty or malformed pushes', () => {
    worker.listeners.get('push')?.(pushEvent(undefined).event);
    worker.listeners.get('push')?.(pushEvent({ data: {} }).event);
    worker.listeners.get('push')?.({ data: { json: () => { throw new Error('bad json'); } }, waitUntil: vi.fn() });
    expect(worker.scope.registration.showNotification).not.toHaveBeenCalled();
  });

  it('opens the linked page when the notification is clicked and no window exists', async () => {
    const waits: Promise<unknown>[] = [];
    const close = vi.fn();
    worker.listeners.get('notificationclick')?.({
      notification: { close, data: { link: '/tagihan' } },
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
    });
    await Promise.all(waits);
    expect(close).toHaveBeenCalled();
    expect(worker.scope.clients.openWindow).toHaveBeenCalledWith('/tagihan');
  });

  it('focuses and navigates an existing window', async () => {
    const navigate = vi.fn(() => Promise.resolve());
    const focused = { navigate };
    worker.scope.clients.matchAll.mockResolvedValue([{ focus: () => Promise.resolve(focused) }]);
    const waits: Promise<unknown>[] = [];
    worker.listeners.get('notificationclick')?.({
      notification: { close: vi.fn(), data: { link: '//evil.test' } },
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
    });
    await Promise.all(waits);
    expect(navigate).toHaveBeenCalledWith('/notifikasi');
    expect(worker.scope.clients.openWindow).not.toHaveBeenCalled();
  });
});
