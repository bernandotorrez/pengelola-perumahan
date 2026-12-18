import { useQuery } from '@tanstack/react-query';
import { getManualCode } from './api';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { VisitorQr } from './VisitorQr';

export function VisitorCardShare({ token, passId }: { token: string; passId: string }) {
  const { t } = useTranslation();
  const manual = useQuery({
    queryKey: ['visitor-manual-code', passId],
    queryFn: () => getManualCode(passId),
    gcTime: 0,
  });
  const url = new URL('/g/' + token, window.location.origin).href;
  const whatsapp = new URL('https://wa.me/');
  const message = t('visitors.whatsapp_text', { url });
  whatsapp.searchParams.set('text', manual.data
    ? message + '\n' + t('visitors.manual_message', { code: manual.data })
    : message);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('visitors.copied'));
    } catch {
      toast.error(t('visitors.copy_failed'));
    }
  }

  return (
    <div className="space-y-4">
      <VisitorQr url={url} download />
      <p className="text-center text-sm text-text-muted">{t('visitors.gate_hint')}</p>
      {manual.isError && (
        <Button variant="outline" onClick={() => void manual.refetch()}>{t('visitors.retry_manual')}</Button>
      )}
      <dl className="divide-y divide-divider rounded-xl border border-divider px-3 text-left">
        {[
          ...(manual.data ? [{ label: t('visitors.card_code'), value: manual.data, action: t('visitors.copy_code') }] : []),
          { label: t('visitors.card_link'), value: url, action: t('visitors.copy_link') },
        ].map(({ label, value, action }) => (
          <div key={label} className="py-3">
            <dt className="text-sm text-text-muted">{label}</dt>
            <dd className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
              <code className={value === url ? 'break-all text-sm text-text select-all' : 'text-2xl font-bold tracking-widest select-all'}>{value}</code>
              <Button variant="outline" className="shrink-0" onClick={() => void copy(value)}>{action}</Button>
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap justify-center gap-3">
        {!manual.isPending && <Button asChild>
          <a href={whatsapp.href} target="_blank" rel="noopener noreferrer">{t('visitors.whatsapp')}</a>
        </Button>}
        <Button asChild variant="outline">
          <Link to="/g/$token" params={{ token }}>{t('visitors.open_card')}</Link>
        </Button>
      </div>
    </div>
  );
}
