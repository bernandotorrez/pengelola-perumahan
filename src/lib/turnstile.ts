/**
 * Cloudflare Turnstile (CAPTCHA) for the public auth forms.
 *
 * The site key is public. The matching secret key lives only in Supabase (Authentication > Attack Protection >
 * CAPTCHA), which verifies the token we hand to `signInWithPassword`, `signUp` and `resetPasswordForEmail`.
 * With no site key the widget is not rendered and no token is sent: local development and any environment where
 * Supabase CAPTCHA protection is off keep working unchanged.
 */

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export type TurnstileRenderOptions = {
  sitekey: string;
  theme?: 'light' | 'dark' | 'auto';
  language?: string;
  callback: (token: string) => void;
  'expired-callback': () => void;
  'error-callback': () => void;
};

export type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export function getTurnstileSiteKey(): string {
  const raw: unknown = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function isTurnstileEnabled(): boolean {
  return getTurnstileSiteKey() !== '';
}

/** Options to spread into the Supabase auth call; empty when there is no token. */
export function captchaOptions(token: string | null): { captchaToken?: string } {
  return token ? { captchaToken: token } : {};
}

let scriptPromise: Promise<TurnstileApi> | null = null;

export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error('turnstile.unavailable'));
    };
    script.onerror = () => reject(new Error('turnstile.load_failed'));
    document.head.appendChild(script);
  }).catch((err: unknown) => {
    // Allow a later attempt (for example after the network comes back).
    scriptPromise = null;
    throw err;
  });
  return scriptPromise;
}
