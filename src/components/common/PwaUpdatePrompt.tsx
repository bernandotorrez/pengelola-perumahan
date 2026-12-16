import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { startUpdateChecks } from './swUpdateChecks';

const UPDATE_CHECK_MS = 5 * 60 * 1000;
const MIN_GAP_MS = 30 * 1000;

export function PwaUpdatePrompt() {
  const shownRef = useRef(false);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    // The browser only looks for a new version when a page loads, so a screen that stays open all day
    // (the guard post TV, a phone left in the background) is polled here, and again when it is used.
    onRegisteredSW(_url, registration) {
      if (registration) {
        startUpdateChecks(registration, { intervalMs: UPDATE_CHECK_MS, minGapMs: MIN_GAP_MS });
      }
    },
  });

  useEffect(() => {
    if (!needRefresh || shownRef.current) {
      return;
    }
    shownRef.current = true;
    toast.info('Versi baru tersedia', {
      id: 'pwa-update',
      duration: Number.POSITIVE_INFINITY,
      action: {
        label: 'Muat ulang',
        onClick: () => {
          void updateServiceWorker(true);
        },
      },
    });
  }, [needRefresh, updateServiceWorker]);

  return null;
}
