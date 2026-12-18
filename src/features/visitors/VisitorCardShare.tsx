import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { VisitorQr } from './VisitorQr';

export function VisitorCardShare({ token }: { token: string }) {
  const { t } = useTranslation();
  const url = new URL('/g/' + token, window.location.origin).href;
  const whatsapp = new URL('https://wa.me/');
  whatsapp.searchParams.set('text', t('visitors.whatsapp_text', { url }));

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
      <dl className="divide-y divide-divider rounded-xl border border-divider px-3 text-left">
        {[
          { label: t('visitors.card_code'), value: token, action: t('visitors.copy_code') },
          { label: t('visitors.card_link'), value: url, action: t('visitors.copy_link') },
        ].map(({ label, value, action }) => (
          <div key={label} className="py-3">
            <dt className="text-sm text-text-muted">{label}</dt>
            <dd className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
              <code className="break-all text-sm text-text select-all">{value}</code>
              <Button variant="outline" className="shrink-0" onClick={() => void copy(value)}>{action}</Button>
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap justify-center gap-3">
        <Button asChild>
          <a href={whatsapp.href} target="_blank" rel="noopener noreferrer">{t('visitors.whatsapp')}</a>
        </Button>
        <Button asChild variant="outline">
          <Link to="/g/$token" params={{ token }}>{t('visitors.open_card')}</Link>
        </Button>
      </div>
    </div>
  );
}
