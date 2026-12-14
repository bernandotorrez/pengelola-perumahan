import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  captchaOptions,
  getTurnstileSiteKey,
  isTurnstileEnabled,
  loadTurnstile,
} from '@/lib/turnstile';

export type TurnstileState = {
  enabled: boolean;
  /** True when a form may submit: the check is off, or a token is present. */
  ready: boolean;
  token: string | null;
  /** Spread into the `options` of the Supabase auth call. */
  options: { captchaToken?: string };
  /** A token works once; call this after every attempt that reached Supabase. */
  reset: () => void;
  resetCount: number;
  setToken: (token: string | null) => void;
};

export function useTurnstile(): TurnstileState {
  const enabled = isTurnstileEnabled();
  const [token, setToken] = useState<string | null>(null);
  const [resetCount, setResetCount] = useState(0);

  const reset = useCallback(() => {
    setToken(null);
    setResetCount((n) => n + 1);
  }, []);

  return useMemo(
    () => ({
      enabled,
      ready: !enabled || token !== null,
      token,
      options: captchaOptions(token),
      reset,
      resetCount,
      setToken,
    }),
    [enabled, token, reset, resetCount],
  );
}

export function TurnstileField({ turnstile }: { turnstile: TurnstileState }) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const { enabled, setToken, resetCount } = turnstile;

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        const container = containerRef.current;
        if (cancelled || !container || widgetIdRef.current !== null) return;
        widgetIdRef.current = api.render(container, {
          sitekey: getTurnstileSiteKey(),
          theme: 'light',
          language: 'id',
          callback: (value) => setToken(value),
          'expired-callback': () => setToken(null),
          'error-callback': () => setToken(null),
        });
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null) {
        window.turnstile?.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [enabled, setToken]);

  useEffect(() => {
    if (resetCount > 0 && widgetIdRef.current !== null) {
      window.turnstile?.reset(widgetIdRef.current);
    }
  }, [resetCount]);

  if (!enabled) return null;

  return (
    <div role="group" aria-label={t('auth.captcha_label')} className="space-y-2">
      <div ref={containerRef} data-testid="turnstile-container" className="min-h-[65px]" />
      {loadFailed ? (
        <p role="alert" className="text-sm font-medium text-danger-text">
          {t('auth.captcha_load_failed')}
        </p>
      ) : null}
    </div>
  );
}
