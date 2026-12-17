import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { acquireSlot, holdsSlot, releaseSlot, slotVersion, subscribeSlots } from './liveSlots';
import { effectiveStreamMode, streamFrameSandbox, streamUrl, type StreamAddress } from './stream';

/** What the HLS player tells the page around it (src/player/main.ts). */
export const PLAYER_MESSAGE = 'satupagar-cctv';
export type LiveStatus = 'loading' | 'playing' | 'error' | 'loaded';

/** A preview stops by itself after this long, so a forgotten tab does not stream for hours. */
export const PREVIEW_MAX_MS = 3 * 60 * 1000;

/**
 * The camera's page or player in a sandboxed frame. The HLS player reports whether the stream really plays;
 * for any other page the browser only says that it loaded.
 */
export function LiveFrame({
  name,
  url,
  mode,
  onStatus,
}: {
  name: string;
  url: string;
  mode: string | null;
  onStatus?: (status: LiveStatus, detail?: string) => void;
}) {
  const { t } = useTranslation();
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (mode !== 'hls' || !onStatus) return;
    function onMessage(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow) return;
      const data: unknown = event.data;
      if (typeof data !== 'object' || data === null) return;
      const { type, status, detail } = data as { type?: unknown; status?: unknown; detail?: unknown };
      if (type === PLAYER_MESSAGE && (status === 'loading' || status === 'playing' || status === 'error')) {
        onStatus?.(status, typeof detail === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(detail) ? detail : undefined);
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [mode, onStatus]);

  return (
    <iframe
      ref={frame}
      src={url}
      title={t('cctv.live_frame_title', { name })}
      className="size-full border-0"
      sandbox={streamFrameSandbox(mode)}
      referrerPolicy="no-referrer"
      allow="fullscreen"
      allowFullScreen
      onLoad={() => {
        if (mode !== 'hls') onStatus?.('loaded');
      }}
    />
  );
}

function StatusLine({ status, mode, detail }: { status: LiveStatus; mode: string | null; detail?: string }) {
  const { t } = useTranslation();
  const tone = status === 'playing' ? 'text-success-text' : status === 'error' ? 'text-danger-text' : 'text-text-muted';
  const key = status === 'loaded' && mode === 'hls' ? 'loading' : status;
  return (
    <p role="status" className={`text-sm font-medium ${tone}`}>
      {t(`cctv.live_status_${key}`)}
      {status === 'error' && detail ? ` (${detail})` : ''}
    </p>
  );
}

/** Full-size view in a dialog. With `showStatus` (admin) it also says whether the stream worked. */
export function LiveViewDialog({
  camera,
  label,
  showStatus = false,
  variant = 'primary',
}: {
  camera: StreamAddress & { name: string };
  label: string;
  showStatus?: boolean;
  variant?: 'primary' | 'outline';
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<LiveStatus>('loading');
  const [detail, setDetail] = useState<string | undefined>();
  const url = streamUrl(camera);
  if (!url) return null;
  const onStatus = (next: LiveStatus, why?: string) => {
    setStatus(next);
    setDetail(why);
  };

  return (
    <Dialog onOpenChange={(open) => open && onStatus('loading')}>
      <DialogTrigger asChild>
        <Button variant={variant} aria-label={`${label} ${camera.name}`}>{label}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="break-words">{camera.name}</DialogTitle>
          <DialogDescription>{t('cctv.live_blank_hint')}</DialogDescription>
        </DialogHeader>
        <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
          <LiveFrame name={camera.name} url={url} mode={effectiveStreamMode(camera)} onStatus={onStatus} />
        </div>
        {showStatus && <StatusLine status={status} mode={effectiveStreamMode(camera)} detail={detail} />}
        {effectiveStreamMode(camera) !== 'hls' && (
          <Button asChild variant="outline" className="w-fit">
            <a href={url} target="_blank" rel="noopener noreferrer">{t('cctv.live_open_tab')}</a>
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}

function usePageVisible() {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return visible;
}

/**
 * A small live preview inside the camera card. It stays light by playing only while it is on screen, with a
 * couple of previews at a time, stopping when the tab is hidden or after a few minutes, and not starting by
 * itself when the device asks to save data. Everything else shows a still box with a play button.
 */
export function LivePreviewTile({ camera }: { camera: StreamAddress & { name: string } }) {
  const { t } = useTranslation();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const url = streamUrl(camera);
  const [onScreen, setOnScreen] = useState(false);
  const [asked, setAsked] = useState(false);
  const [expired, setExpired] = useState(false);
  const pageVisible = usePageVisible();
  const version = useSyncExternalStore(subscribeSlots, slotVersion);
  const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);

  useEffect(() => {
    const element = box.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const seen = Boolean(entry?.isIntersecting);
        setOnScreen(seen);
        if (!seen) setAsked(false);
      },
      { threshold: 0.5 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Takes or gives back a slot; the slot store tells this component when that changed, and `playing` is read from it.
  const wants = Boolean(url) && pageVisible && !expired && (asked || (onScreen && !saveData));
  useEffect(() => {
    if (wants) acquireSlot(id, asked);
    else releaseSlot(id);
  }, [wants, asked, id, version]);
  useEffect(() => () => releaseSlot(id), [id]);
  const playing = wants && holdsSlot(id);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setExpired(true);
      setAsked(false);
    }, PREVIEW_MAX_MS);
    return () => window.clearTimeout(timer);
  }, [playing]);

  if (!url) return null;
  return (
    <div ref={box} data-live-preview={camera.name} className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
      {playing ? (
        <LiveFrame name={camera.name} url={url} mode={effectiveStreamMode(camera)} />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-sm text-white">
          {expired && <span>{t('cctv.preview_stopped')}</span>}
          <Button
            variant="outline"
            size="sm"
            aria-label={t('cctv.preview_play_named', { name: camera.name })}
            onClick={() => {
              setExpired(false);
              setAsked(true);
            }}
          >
            {t('cctv.preview_play')}
          </Button>
        </div>
      )}
    </div>
  );
}
