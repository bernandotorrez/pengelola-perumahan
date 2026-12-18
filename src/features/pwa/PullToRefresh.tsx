import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowDown, Loader2, RotateCw } from '@/components/icons';
import { isInstalled } from './useInstallPrompt';

const threshold = 80;

function canPull(target: EventTarget | null, main: HTMLElement) {
  if (!(target instanceof Element) || window.scrollY > 0) return false;
  if (target.closest('input, textarea, select, [contenteditable], [role="slider"], video, canvas')) return false;
  for (let node: Element | null = target; node && node !== main; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
      return false;
    }
  }
  return true;
}

export function PullToRefresh() {
  const client = useQueryClient();
  const { t } = useTranslation();
  const indicator = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'pull' | 'release' | 'refreshing' | null>(null);

  useEffect(() => {
    const main = indicator.current?.closest('main');
    if (!main || !isInstalled()) return;

    const root = document.documentElement;
    const previous = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = 'none';
    let start: Touch | undefined;
    let pulling = false;
    let ready = false;
    let busy = false;

    function cancel() {
      start = undefined;
      pulling = ready = false;
      if (!busy) setPhase(null);
    }

    function begin(event: TouchEvent) {
      cancel();
      if (!busy && event.touches.length === 1 && canPull(event.target, event.currentTarget as HTMLElement)) {
        start = event.touches[0];
      }
    }

    function move(event: TouchEvent) {
      if (!start) return;
      if (event.touches.length !== 1 || !event.cancelable || window.scrollY > 0) return cancel();
      const finger = event.touches[0];
      if (!finger) return cancel();
      const dy = finger.clientY - start.clientY;
      const dx = Math.abs(finger.clientX - start.clientX);
      if (!pulling && (dy <= 0 || dx >= dy)) return cancel();
      event.preventDefault();
      pulling = true;
      ready = dy >= threshold;
      setPhase(ready ? 'release' : dy > 8 ? 'pull' : null);
    }

    async function end() {
      if (!ready) return cancel();
      busy = true;
      cancel();
      setPhase('refreshing');
      try {
        if (!navigator.onLine) throw new Error('offline');
        await client.refetchQueries({ type: 'active' }, { throwOnError: true, cancelRefetch: false });
      } catch {
        toast.error(t('pwa.refreshFailed'));
      } finally {
        busy = false;
        setPhase(null);
      }
    }

    main.addEventListener('touchstart', begin, { passive: true });
    main.addEventListener('touchmove', move, { passive: false });
    main.addEventListener('touchend', end);
    main.addEventListener('touchcancel', cancel);
    return () => {
      root.style.overscrollBehaviorY = previous;
      main.removeEventListener('touchstart', begin);
      main.removeEventListener('touchmove', move);
      main.removeEventListener('touchend', end);
      main.removeEventListener('touchcancel', cancel);
    };
  }, [client, t]);

  const Icon = phase === 'refreshing' ? Loader2 : phase === 'release' ? RotateCw : ArrowDown;
  return (
    <div ref={indicator} role="status" className="pointer-events-none fixed inset-x-0 top-20 z-40 flex justify-center">
      {phase && (
        <span className="flex items-center gap-2 rounded-full border border-divider bg-surface px-4 py-2 text-sm text-text shadow-md">
          <Icon aria-hidden="true" className={phase === 'refreshing' ? 'size-4 motion-safe:animate-spin' : 'size-4'} />
          {t(`pwa.${phase}`)}
        </span>
      )}
    </div>
  );
}
