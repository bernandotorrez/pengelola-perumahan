import Hls from 'hls.js';
import { parsePlayerSource } from './source';

/**
 * Plays one HLS stream. This page is only meant to be framed by the app, in a sandbox without its own origin
 * (see the CCTV live view); opened on its own it refuses to run.
 */
const video = document.getElementById('cam');
const message = document.getElementById('msg');

/** Tells the app around this page how the stream is doing; it carries no address or other data. */
function report(status: 'loading' | 'playing' | 'error') {
  window.parent.postMessage({ type: 'satupagar-cctv', status }, '*');
}

function show(text: string) {
  if (!(message instanceof HTMLElement)) return;
  message.textContent = text;
  message.style.display = 'flex';
}

function start() {
  if (!(video instanceof HTMLVideoElement)) return;
  if (window.top === window.self) {
    show('Buka tayangan ini dari menu CCTV di aplikasi.');
    return;
  }
  report('loading');
  const source = parsePlayerSource(window.location.search);
  if (!source) {
    show('Alamat siaran tidak valid.');
    report('error');
    return;
  }
  const failed = () => {
    show('Siaran tidak bisa diputar. Mungkin sedang tidak aktif atau tidak mengizinkan penayangan.');
    report('error');
  };
  video.addEventListener('playing', () => report('playing'), { once: true });

  if (Hls.isSupported()) {
    const hls = new Hls({ lowLatencyMode: true });
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) {
        hls.destroy();
        failed();
      }
    });
    hls.loadSource(source);
    hls.attachMedia(video);
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
    // Safari and iOS play HLS themselves.
    video.src = source;
    video.addEventListener('error', failed, { once: true });
  } else {
    failed();
  }
  void video.play().catch(() => undefined);
}

start();
