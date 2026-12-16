interface UpdateCheckOptions {
  /** How often an open, visible tab looks for a new version. */
  intervalMs: number;
  /** Never check twice within this gap (tab switching, flaky connections). */
  minGapMs: number;
}

/**
 * Makes an open tab notice a new deployment quickly: on a timer, when the tab comes back to the front,
 * and when the connection returns. `registration.update()` only re-fetches the small service worker file,
 * and the browser compares it byte for byte, so a check costs one tiny request.
 * Returns a function that stops all of it.
 */
export function startUpdateChecks(
  registration: ServiceWorkerRegistration,
  { intervalMs, minGapMs }: UpdateCheckOptions,
): () => void {
  let lastCheck = -Infinity;

  function check() {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    // A new version that is already downloading will announce itself; do not interrupt it.
    if (registration.installing) return;
    const now = Date.now();
    if (now - lastCheck < minGapMs) return;
    lastCheck = now;
    registration.update().catch(() => undefined);
  }

  const timer = window.setInterval(check, intervalMs);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', check);

  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('online', check);
  };
}
