import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { DocumentLibrary } from './DocumentLibrary';

export function DocumentsPage() {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <PageHeader
        title={t('documents.resident.title')}
        subtitle={t('documents.resident.subtitle')}
      />
      <DocumentLibrary />
    </div>
  );
}
