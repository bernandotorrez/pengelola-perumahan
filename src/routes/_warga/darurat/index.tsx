import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SecurityPostContact } from '@/features/home/SecurityPostContact';

export const Route = createFileRoute('/_warga/darurat/')({ component: EmergencyPage });

function EmergencyPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t('nav.panic')} backTo="/" />
      <Card>
        <CardHeader>
          <CardTitle>{t('common.coming_soon')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>{t('home.emergencyHelp')}</p>
          <SecurityPostContact />
        </CardContent>
      </Card>
    </>
  );
}
