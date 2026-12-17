import Hls from 'hls.js';
import { choosePlayback, errorDetail } from './playback';
import { parsePlayerSource } from './source';

/**
 * Plays one HLS stream. This page is only meant to be framed by the app, in a sandbox without its own origin
 * (see the CCTV live view); opened on its own it refuses to run.
 */
const video = document.getElementById('cam');
const message = document.getElementById('msg');

/** Tells the app around this page how the stream is doing; it carries no address, only a short failure code. */
function report(status: 'loading' | 'playing' | 'error', detail?: string) {
  window.parent.postMessage({ type: 'satupagar-cctv', status, detail: errorDetail(detail) }, '*');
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
    report('error', 'bad-source');
    return;
  }
  const failed = (detail: string) => {
    const code = errorDetail(detail);
    show(`Siaran tidak bisa diputar. Mungkin sedang tidak aktif atau tidak mengizinkan penayangan.${code ? ` (${code})` : ''}`);
    report('error', detail);
  };
  video.addEventListener('playing', () => report('playing'), { once: true });

  const way = choosePlayback({
    native: video.canPlayType('application/vnd.apple.mpegurl') !== '',
    hlsJs: Hls.isSupported(),
  });
  if (way === 'native') {
    video.src = source;
    video.addEventListener('error', () => failed(`media-${video.error?.code ?? 0}`), { once: true });
  } else if (way === 'hlsjs') {
    // No web worker: its inline blob worker is blocked by this page's policy and the fallback differs per browser.
    const hls = new Hls({ lowLatencyMode: true, enableWorker: false });
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) {
        hls.destroy();
        failed(data.details);
      }
    });
    hls.loadSource(source);
    hls.attachMedia(video);
  } else {
    failed('unsupported');
    return;
  }
  void video.play().catch(() => undefined);
}

start();
