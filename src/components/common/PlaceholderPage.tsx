import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';

interface PlaceholderPageProps {
  title: string;
  description?: string;
  backTo?: string;
}

export function PlaceholderPage({ title, description, backTo }: PlaceholderPageProps) {
  const { t } = useTranslation();

  return (
    <div>
      <PageHeader title={title} backTo={backTo} />
      <div className="rounded-[14px] border border-divider bg-surface p-6 shadow-sm">
        <p className="text-base font-semibold text-text">{t('common.coming_soon')}</p>
        {description ? <p className="mt-1 text-sm text-text-muted">{description}</p> : null}
      </div>
    </div>
  );
}
