import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';

export function VisitorQrCamera({ onRead }: { onRead: (value: string) => void }) {
  const { t } = useTranslation();
  const preview = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = preview.current;
    if (!video) return;
    let completed = false;
    let stop: (() => void) | undefined;

    void import('@zxing/browser').then(async ({ BrowserQRCodeReader }) => {
      if (completed) return;
      const reader = new BrowserQRCodeReader();
      const controls = await reader.decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: 'environment' } } },
        video,
        (result, _error, scan) => {
          if (!result || completed) return;
          completed = true;
          scan.stop();
          onRead(result.getText());
        },
      );
      if (completed) controls.stop();
      else stop = () => controls.stop();
    }).catch(() => {
      if (!completed) setFailed(true);
    });

    return () => {
      completed = true;
      stop?.();
    };
  }, [onRead]);

  return failed ? (
    <Alert variant="warning">{t('visitor_gate.camera_unavailable')}</Alert>
  ) : (
    <video ref={preview} muted playsInline aria-hidden="true" className="aspect-video w-full rounded-xl bg-black object-cover" />
  );
}
