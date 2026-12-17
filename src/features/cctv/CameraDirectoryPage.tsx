import { useQuery } from '@tanstack/react-query';
import { Camera } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useAuth } from '@/features/auth/useAuth';
import { listCameras, type DirectoryCamera } from './api';
import { HIK_CONNECT_STORES, hikConnectHref, safeCameraUrl } from './hik-connect';
import { streamUrl } from './stream';

const GUIDE_KEY = 'wk.cctv.guide';

export function CameraDirectoryPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const cameras = useQuery({
    queryKey: ['cameras', 'directory', claims?.estate_id, session?.user.id, claims?.claims_version, claims?.aal],
    enabled: Boolean(claims?.estate_id),
    queryFn: listCameras,
  });

  return (
    <div className="space-y-4">
      <PageHeader title={t('cctv.directory')} backTo="/" />
      <HikConnectGuide />
      {cameras.isPending ? (
        <p role="status">{t('common.loading')}</p>
      ) : cameras.isError ? (
        <Alert
          title={t('cctv.load_error')}
          variant="danger"
          action={<Button variant="outline" onClick={() => void cameras.refetch()}>{t('common.retry')}</Button>}
        />
      ) : cameras.data.length === 0 ? (
        <EmptyState title={t('cctv.empty_directory')} icon={<Camera aria-hidden="true" />} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cameras.data.map((camera) => (
            <li key={camera.id}><CameraCard camera={camera} /></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HikConnectGuide() {
  const { t } = useTranslation();
  const [initiallyOpen] = useState(() => {
    try {
      return localStorage.getItem(GUIDE_KEY) !== 'read';
    } catch {
      return true;
    }
  });

  function markGuideRead() {
    try {
      localStorage.setItem(GUIDE_KEY, 'read');
    } catch {
      // The guide remains available when browser storage is disabled.
    }
  }

  return (
    <details
      open={initiallyOpen}
      onToggle={(event) => {
        if (!event.currentTarget.open) markGuideRead();
      }}
      className="rounded-2xl border border-divider bg-surface"
    >
      <summary className="sp-focus min-h-[44px] cursor-pointer rounded-2xl px-4 py-3 font-semibold">
        {t('cctv.guide_title')}
      </summary>
      <div className="space-y-3 px-4 pb-4 text-sm">
        <ol className="list-decimal space-y-1 pl-5">
          <li>{t('cctv.guide_install')}</li>
          <li>{t('cctv.guide_sign_in')}</li>
          <li>{t('cctv.guide_select')}</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <a href={HIK_CONNECT_STORES.android}>{t('cctv.google_play')}</a>
          </Button>
          <Button asChild variant="outline">
            <a href={HIK_CONNECT_STORES.ios}>{t('cctv.app_store')}</a>
          </Button>
          <Button asChild variant="ghost">
            <a href={HIK_CONNECT_STORES.official}>{t('cctv.official_site')}</a>
          </Button>
        </div>
      </div>
    </details>
  );
}

function CameraCard({ camera }: { camera: DirectoryCamera }) {
  const { t } = useTranslation();
  const place = [
    camera.location_text,
    camera.block_code && t('cctv.block_label', { code: camera.block_code }),
  ].filter(Boolean).join(' · ');
  const href = hikConnectHref(camera.app_link, navigator.userAgent);
  const webLink = safeCameraUrl(camera.web_link);
  const liveUrl = streamUrl(camera);

  return (
    <Card className="space-y-3">
      <div className="space-y-1 break-words">
        <CardTitle>{camera.name}</CardTitle>
        {place && <CardDescription>{place}</CardDescription>}
        {camera.visibility === 'internal' && <CardDescription>{t('cctv.internal')}</CardDescription>}
      </div>
      {liveUrl && <LiveViewDialog name={camera.name} url={liveUrl} />}
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="outline" aria-label={t('cctv.open_named', { name: camera.name })}>
            {t('cctv.open')}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-words">{camera.name}</DialogTitle>
            <DialogDescription>
              {camera.channel_no
                ? t('cctv.select_channel', { name: camera.name, channel: camera.channel_no })
                : t('cctv.select_camera', { name: camera.name })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <a href={href}>{t('cctv.open_app')}</a>
            </Button>
            {webLink && (
              <Button asChild variant="outline">
                <a href={webLink} target="_blank" rel="noopener noreferrer">{t('cctv.open_web')}</a>
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/**
 * The camera's own HTTPS page inside a sandboxed frame. The frame is only created while the dialog is open, so a
 * list of cameras loads nothing from outside. It gets no referrer and may run its own scripts, never ours.
 */
function LiveViewDialog({ name, url }: { name: string; url: string }) {
  const { t } = useTranslation();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button aria-label={t('cctv.watch_live_named', { name })}>{t('cctv.watch_live')}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="break-words">{name}</DialogTitle>
          <DialogDescription>{t('cctv.live_blank_hint')}</DialogDescription>
        </DialogHeader>
        <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
          <iframe
            src={url}
            title={t('cctv.live_frame_title', { name })}
            className="size-full border-0"
            sandbox="allow-scripts allow-same-origin allow-popups"
            referrerPolicy="no-referrer"
            allow="fullscreen"
            allowFullScreen
          />
        </div>
        <Button asChild variant="outline" className="w-fit">
          <a href={url} target="_blank" rel="noopener noreferrer">{t('cctv.live_open_tab')}</a>
        </Button>
      </DialogContent>
    </Dialog>
  );
}
