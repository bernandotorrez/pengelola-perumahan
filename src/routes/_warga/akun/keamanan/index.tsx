import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ResetPasswordForm } from '@/features/auth/components/ResetPasswordForm';
import { useAuth } from '@/features/auth/useAuth';

export const Route = createFileRoute('/_warga/akun/keamanan/')({ component: AccountSecurityPage });

function AccountSecurityPage() {
  const { t } = useTranslation();
  const { claims, nextAal } = useAuth();
  return (
    <div className="space-y-4">
      <PageHeader title={t('account.security')} backTo="/akun" />
      <Card>
        <CardHeader>
          <CardTitle>{t('account.changePassword')}</CardTitle>
        </CardHeader>
        <CardContent className="max-w-md">
          <ResetPasswordForm mode="change" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('account.mfa')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>{t(nextAal === 'aal2' ? 'account.mfaActive' : 'account.mfaInactive')}</p>
          {nextAal !== 'aal2' ? (
            <Button asChild>
              <Link to="/akun/keamanan/mfa" search={{ redirect: '/akun/keamanan' }}>
                {t('account.enableMfa')}
              </Link>
            </Button>
          ) : claims?.aal !== 'aal2' ? (
            <Button asChild variant="outline">
              <Link to="/mfa-verifikasi" search={{ redirect: '/akun/keamanan' }}>
                {t('account.verifyMfa')}
              </Link>
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
