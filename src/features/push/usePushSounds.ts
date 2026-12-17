import { useEffect } from 'react';

type Note = [frequency: number, delay: number, duration: number];
const sounds: Record<string, Note[]> = {
  billing: [[880, 0, 0.65], [1760, 0, 0.18]],
  announcement: [[659, 0, 0.35], [830, 0.14, 0.4], [988, 0.28, 0.5]],
  approval: [[520, 0, 0.09], [620, 0.16, 0.09]],
  alarm: [[620, 0, 0.24], [920, 0.22, 0.24], [620, 0.44, 0.24], [920, 0.66, 0.3]],
};

function play(context: AudioContext, notes: Note[], alarm: boolean) {
  const now = context.currentTime;
  for (const [frequency, delay, duration] of notes) {
    const start = now + delay;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = alarm ? 'triangle' : 'sine';
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(alarm ? 0.18 : 0.085, start + 0.01);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + duration);
  }
}

export function usePushSounds() {
  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker || !window.AudioContext) return;
    let audio: AudioContext | undefined;

    // Mobile browsers require a user gesture to start or resume Web Audio.
    function unlock() {
      if (window.Notification?.permission !== 'granted' || audio?.state === 'running') return;
      try {
        audio ??= new AudioContext();
        void audio.resume().catch(() => {});
      } catch {
        // The worker will keep the system sound when audio is unavailable.
      }
    }

    function receive(event: MessageEvent) {
      const message = event.data;
      const port = event.ports[0];
      if (message?.type !== 'satupagar-push-sound' || !port || event.source !== worker.controller) return;
      const alarm = message.urgent && (message.category === 'panic' || message.category === 'announcement');
      const notes = sounds[alarm ? 'alarm' : message.category];
      let played = false;
      try {
        if (notes && audio?.state === 'running' && document.visibilityState === 'visible' && Date.now() < message.deadline) {
          play(audio, notes, alarm);
          played = true;
        }
      } finally {
        port.postMessage(played);
        port.close();
      }
    }

    document.addEventListener('click', unlock, true);
    document.addEventListener('touchend', unlock, true);
    document.addEventListener('keydown', unlock, true);
    worker.addEventListener('message', receive);
    return () => {
      document.removeEventListener('click', unlock, true);
      document.removeEventListener('touchend', unlock, true);
      document.removeEventListener('keydown', unlock, true);
      worker.removeEventListener('message', receive);
      void audio?.close().catch(() => {});
    };
  }, []);
}
