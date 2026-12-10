import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function PwaUpdatePrompt() {
  const shownRef = useRef(false);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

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
