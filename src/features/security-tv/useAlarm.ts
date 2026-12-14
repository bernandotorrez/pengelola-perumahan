import { useCallback, useEffect, useRef, useState } from 'react';

export const ALARM_URL = '/sounds/alarm.mp3';

/**
 * Loops the alarm while `ringing` is true. Browsers only allow audio after a user gesture, so
 * `enable` must be called from a click once; after that the alarm can start by itself.
 */
export function useAlarm(ringing: boolean) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const enable = useCallback(async () => {
    const element = new Audio(ALARM_URL);
    element.loop = true;
    try {
      // Playing and pausing inside the click unlocks later automatic playback.
      await element.play();
      element.pause();
      element.currentTime = 0;
      audio.current = element;
      setBlocked(false);
      setEnabled(true);
    } catch {
      setBlocked(true);
    }
  }, []);

  useEffect(() => {
    const element = audio.current;
    if (!enabled || !element) return;
    if (ringing) {
      void element.play().catch(() => setBlocked(true));
    } else {
      element.pause();
      element.currentTime = 0;
    }
  }, [enabled, ringing]);

  useEffect(
    () => () => {
      audio.current?.pause();
      audio.current = null;
    },
    [],
  );

  return { enabled, blocked, enable };
}
