import { Link } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { isBoard } from '@/lib/permissions';
import type { LegalDocument } from './LegalDraft';

const Preview =
  import.meta.env.DEV || import.meta.env.VITE_APP_ENV === 'staging'
    ? lazy(() => import('./LegalDraft'))
    : null;

export function LegalPage({ document }: { document: LegalDocument }) {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const isPrivacy = document === 'privacy';
  const title = t(isPrivacy ? 'account.privacyPolicy' : 'account.terms');

  return (
    <main id="main" className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <PageHeader
        title={title}
        actions={
          <Button variant="outline" asChild>
            <Link to={isPrivacy ? '/syarat-penggunaan' : '/kebijakan-privasi'}>
              {t(isPrivacy ? 'account.terms' : 'account.privacyPolicy')}
            </Link>
          </Button>
        }
      />
      {Preview && isBoard(claims) && claims?.aal === 'aal2' ? (
        <Suspense fallback={<p role="status">{t('common.loading')}</p>}>
          <Preview document={document} />
        </Suspense>
      ) : (
        <Alert>{t('legal.inReview')}</Alert>
      )}
    </main>
  );
}
