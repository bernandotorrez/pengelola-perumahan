import { Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useSecurityPostPhone } from './api';

export function SecurityPostContact() {
  const { t } = useTranslation();
  const query = useSecurityPostPhone();
  const phone = query.data?.replace(/[\s()-]/g, '') ?? '';

  if (query.isLoading) return <p role="status">{t('common.loading')}</p>;
  if (query.isError) {
    return (
      <Button variant="outline" onClick={() => void query.refetch()}>
        {t('home.phoneRetry')}
      </Button>
    );
  }
  if (!/^\+?\d{3,15}$/.test(phone)) {
    return <p className="text-sm text-text-muted">{t('home.noPhone')}</p>;
  }
  const dialNumber = phone.startsWith('62') ? `+${phone}` : phone;
  return (
    <Button asChild variant="outline" className="h-auto whitespace-normal">
      <a href={`tel:${dialNumber}`}>
        <Phone className="size-4 shrink-0" aria-hidden="true" />
        {t('home.callPost', { phone: dialNumber })}
      </a>
    </Button>
  );
}
