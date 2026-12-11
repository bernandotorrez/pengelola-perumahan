import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export function VisitorQr({ url, download = false }: { url: string; download?: boolean }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<{ url: string; image: string | null }>();

  useEffect(() => {
    let active = true;

    QRCode.toDataURL(url, {
      width: 520,
      margin: 4,
      color: { dark: '#000000', light: '#ffffff' },
    }).then(
      (image) => { if (active) setResult({ url, image }); },
      () => { if (active) setResult({ url, image: null }); },
    );

    return () => { active = false; };
  }, [url]);

  if (result?.url !== url) {
    return <Skeleton className="mx-auto aspect-square w-full max-w-[260px]" />;
  }
  if (!result.image) {
    return <Alert variant="danger">{t('visitors.qr_error')}</Alert>;
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <img className="h-auto w-full max-w-[260px]" src={result.image} width={260} height={260} alt={t('visitors.qr_alt')} />
      {download ? (
        <Button asChild variant="outline">
          <a href={result.image} download="kartu-tamu.png">{t('visitors.download')}</a>
        </Button>
      ) : null}
    </div>
  );
}
