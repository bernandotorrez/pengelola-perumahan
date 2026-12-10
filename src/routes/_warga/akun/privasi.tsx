import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export const Route = createFileRoute('/_warga/akun/privasi')({ component: AccountPrivacyPage });

function AccountPrivacyPage() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader title={t('account.privacy')} backTo="/akun" />
      <Card>
        <CardContent>
          <ul className="space-y-1">
            <li>
              <Link
                className="focus-ring inline-flex min-h-[44px] items-center text-action underline"
                to="/kebijakan-privasi"
              >
                {t('account.privacyPolicy')}
              </Link>
            </li>
            <li>
              <Link
                className="focus-ring inline-flex min-h-[44px] items-center text-action underline"
                to="/syarat-penggunaan"
              >
                {t('account.terms')}
              </Link>
            </li>
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('account.downloadData')}</CardTitle>
        </CardHeader>
        <CardContent>
          <p>{t('common.coming_soon')}</p>
        </CardContent>
      </Card>
    </div>
  );
}
