import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { signOutAuth } from '../session';

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const WARNING_BEFORE_MS = 2 * 60 * 1000;

export function AdminIdleWatcher() {
  const navigate = useNavigate();
  const [warnOpen, setWarnOpen] = useState(false);
  const lastActivityRef = useRef(0);

  useEffect(() => {
    lastActivityRef.current = Date.now();
    const bump = () => {
      if (!warnOpen) {
        lastActivityRef.current = Date.now();
      }
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    for (const evt of events) {
      window.addEventListener(evt, bump, { passive: true });
    }

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        setWarnOpen(false);
        void signOutAuth().then(() => navigate({ to: '/masuk' }));
      } else if (elapsed >= IDLE_TIMEOUT_MS - WARNING_BEFORE_MS) {
        setWarnOpen(true);
      }
    }, 15_000);

    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, bump);
      }
      window.clearInterval(interval);
    };
  }, [navigate, warnOpen]);

  return (
    <Dialog open={warnOpen} onOpenChange={setWarnOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sesi pengurus akan segera berakhir</DialogTitle>
          <DialogDescription>
            Anda tidak aktif hampir 30 menit. Demi keamanan data dan keuangan, sesi akan keluar
            otomatis dalam kurang dari 2 menit.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={async () => {
              setWarnOpen(false);
              await signOutAuth();
              await navigate({ to: '/masuk' });
            }}
          >
            Keluar sekarang
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              lastActivityRef.current = Date.now();
              setWarnOpen(false);
            }}
          >
            Perpanjang sesi
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
