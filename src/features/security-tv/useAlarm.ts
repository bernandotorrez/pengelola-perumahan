import { useCallback, useEffect, useRef, useState } from 'react';

export const ALARM_URL = '/sounds/alarm.mp3';
const TEST_MS = 2_500;

/**
 * Loops the alarm while `ringing` is true. Browsers only allow audio after a user gesture, so the page
 * asks for one click (`enable`) every time it opens; after that the alarm can start by itself.
 */
export function useAlarm(ringing: boolean) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const testTimer = useRef<number | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [testing, setTesting] = useState(false);

  const enable = useCallback(async () => {
    const element = new Audio(ALARM_URL);
    element.loop = true;
    try {
      // Play and pause once, silently, inside the user's click: that unlocks later automatic playback.
      element.volume = 0;
      await element.play();
      element.pause();
      element.currentTime = 0;
      element.volume = 1;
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
      void element.play().catch(() => {
        setEnabled(false);
        setBlocked(true);
      });
    } else if (!testing) {
      element.pause();
      element.currentTime = 0;
    }
  }, [enabled, ringing, testing]);

  const test = useCallback(() => {
    if (!audio.current) return;
    if (testTimer.current !== null) window.clearTimeout(testTimer.current);
    setTesting(true);
    void audio.current.play().catch(() => setBlocked(true));
    testTimer.current = window.setTimeout(() => {
      testTimer.current = null;
      setTesting(false);
    }, TEST_MS);
  }, []);

  useEffect(
    () => () => {
      if (testTimer.current !== null) window.clearTimeout(testTimer.current);
      audio.current?.pause();
      audio.current = null;
    },
    [],
  );

  return { enabled, blocked, testing, enable, test };
}
