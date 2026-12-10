import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { AppearanceForm } from '@/features/settings/appearance/AppearanceForm';

export const Route = createFileRoute('/_warga/akun/tampilan')({
  component: AppearancePage,
});

function AppearancePage() {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <PageHeader
        title={t('appearance.title')}
        subtitle={t('appearance.subtitle')}
        backTo="/akun"
      />
      <AppearanceForm />
    </div>
  );
}
