import { useEffect, useRef, useState } from 'react';
import type { PanicListItem } from './api';

function playPanicChime(context: AudioContext) {
  const start = context.currentTime;
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.frequency.setValueAtTime(620, start);
  tone.frequency.setValueAtTime(820, start + 0.2);
  volume.gain.setValueAtTime(0.001, start);
  volume.gain.exponentialRampToValueAtTime(0.16, start + 0.035);
  volume.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
  tone.connect(volume);
  volume.connect(context.destination);
  tone.start(start);
  tone.stop(start + 0.46);
}

export function usePanicSound(incidents: PanicListItem[] | undefined) {
  const audio = useRef<AudioContext | null>(null);
  const played = useRef(new Set<string>());
  const [enabled, setEnabled] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    return () => {
      const context = audio.current;
      audio.current = null;
      if (context) void context.close().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!enabled || !incidents) return;
    const ring = () => {
      const context = audio.current;
      if (document.visibilityState !== 'visible' || context?.state !== 'running') return;
      const incoming = incidents.filter((incident) => incident.status === 'active' && !played.current.has(incident.id));
      if (!incoming.length) return;
      incoming.forEach(({ id }) => played.current.add(id));
      playPanicChime(context);
    };
    ring();
    document.addEventListener('visibilitychange', ring);
    return () => document.removeEventListener('visibilitychange', ring);
  }, [enabled, incidents]);

  async function toggle() {
    if (enabled) {
      setEnabled(false);
      const context = audio.current;
      audio.current = null;
      if (context) await context.close().catch(() => {});
      return;
    }

    try {
      const context = new AudioContext();
      audio.current = context;
      await context.resume();
      if (audio.current === context) {
        setUnavailable(false);
        setEnabled(true);
      }
    } catch {
      const context = audio.current;
      audio.current = null;
      if (context) await context.close().catch(() => {});
      setUnavailable(true);
    }
  }

  return { enabled, unavailable, toggle };
}
