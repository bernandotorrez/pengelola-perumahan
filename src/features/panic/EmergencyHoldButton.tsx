import { Siren } from '@/components/icons';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './EmergencyHoldButton.module.css';

const HOLD_MS = 3_000;

type Props = {
  disabled: boolean;
  onHold: () => void;
  onTap: () => void;
};

export function EmergencyHoldButton({ disabled, onHold, onTap }: Props) {
  const { t } = useTranslation();
  const timer = useRef<number | null>(null);
  const pointer = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const [holding, setHolding] = useState(false);

  function stopHold() {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    pointer.current = null;
    setHolding(false);
  }

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  function startHold(event: PointerEvent<HTMLButtonElement>) {
    if (disabled || !event.isPrimary || event.button !== 0 || pointer.current !== null) return;
    suppressClick.current = false;
    pointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    setHolding(true);
    timer.current = window.setTimeout(() => {
      suppressClick.current = true;
      stopHold();
      onHold();
    }, HOLD_MS);
  }

  function cancelHold(event: PointerEvent<HTMLButtonElement>) {
    if (pointer.current !== event.pointerId) return;
    suppressClick.current = true;
    stopHold();
  }

  function trackHold(event: PointerEvent<HTMLButtonElement>) {
    if (pointer.current !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (
      event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom
    ) cancelHold(event);
  }

  return (
    <button
      type="button"
      disabled={disabled}
      className={`${styles.button} sp-focus relative flex aspect-square w-42 max-w-full touch-manipulation select-none flex-col items-center justify-center gap-2 rounded-full bg-panic p-4 font-bold text-white disabled:opacity-60`}
      onPointerDown={startHold}
      onPointerMove={trackHold}
      onPointerUp={(event) => { if (pointer.current === event.pointerId) stopHold(); }}
      onPointerCancel={cancelHold}
      onLostPointerCapture={cancelHold}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        if (event.detail === 0 || !suppressClick.current) onTap();
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 168 168"
        className="pointer-events-none absolute inset-0 size-full -rotate-90"
      >
        <circle cx="84" cy="84" r="77" fill="none" stroke="currentColor" strokeWidth="4" opacity=".35" />
        {holding && (
          <circle
            cx="84" cy="84" r="77" fill="none" stroke="currentColor" strokeWidth="4" pathLength="1"
            className={styles.progress}
          />
        )}
      </svg>
      <Siren className="size-9" aria-hidden="true" />
      <span>{t('residentEmergency.holdButton')}</span>
    </button>
  );
}
