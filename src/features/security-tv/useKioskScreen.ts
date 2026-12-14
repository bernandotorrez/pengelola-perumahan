import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/** Keeps the TV from sleeping while the page is open. Quietly does nothing where unsupported. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request('screen')) ?? null;
      } catch {
        lock = null;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => {});
    };
  }, []);
}

export function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function useFullscreen() {
  const [active, setActive] = useState(Boolean(document.fullscreenElement));
  useEffect(() => {
    const sync = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };
  return { active, toggle };
}

const KEEP_ALIVE_MS = 60_000;
const REFRESH_AHEAD_MS = 5 * 60_000;

/**
 * Keeps the login of an unattended screen alive. The Supabase client refreshes the access token on
 * its own, but a TV browser can pause timers for a long while; this checks every minute and as soon
 * as the screen wakes or the network returns, and renews the token before it runs out.
 */
export function useSessionKeepAlive() {
  useEffect(() => {
    let stopped = false;
    const keepAlive = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const expiresAt = data.session?.expires_at;
        if (!stopped && expiresAt && expiresAt * 1000 - Date.now() < REFRESH_AHEAD_MS) {
          await supabase.auth.refreshSession();
        }
      } catch {
        // offline for now: the next tick, wake-up or reconnect tries again
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void keepAlive();
    };
    const timer = window.setInterval(() => void keepAlive(), KEEP_ALIVE_MS);
    window.addEventListener('online', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    void keepAlive();
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener('online', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}
