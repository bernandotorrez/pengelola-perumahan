import { Phone } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useSecurityPostPhone } from './api';

export function SecurityPostContact({
  phone,
  compact = false,
}: {
  phone?: string | null;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const query = useSecurityPostPhone();
  const number = (phone ?? query.data)?.replace(/[\s()-]/g, '') ?? '';

  if (!number && query.isLoading) return <p role="status">{t('common.loading')}</p>;
  if (!number && query.isError) {
    return (
      <Button variant="outline" onClick={() => void query.refetch()}>
        {t('home.phoneRetry')}
      </Button>
    );
  }
  if (!/^\+?\d{3,15}$/.test(number)) {
    return <p className="text-sm text-text-muted">{t('home.noPhone')}</p>;
  }
  const dialNumber = number.startsWith('62') ? `+${number}` : number;
  return (
    <Button
      asChild
      variant={compact ? 'ghost' : 'outline'}
      size={compact ? 'sm' : 'md'}
      className={compact ? 'h-auto w-full justify-start px-2 text-left' : 'h-auto whitespace-normal'}
    >
      <a href={`tel:${dialNumber}`}>
        <Phone className="size-4 shrink-0" aria-hidden="true" />
        {t('home.callPost', { phone: dialNumber })}
      </a>
    </Button>
  );
}
