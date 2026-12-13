import { createFileRoute, redirect } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { ensureAuthLoaded } from '@/features/auth/session';
import { MfaEnroll } from '@/features/auth/mfa/MfaEnroll';
import { platformRedirectTarget, resolvePlatformMfaGuard } from '@/features/platform/guard';
import { platformAdminQuery } from '@/features/platform/session';

// Top-level on purpose (`platform_` opts out of the /platform layout): this page is where an admin without a
// second factor lands, so it cannot sit behind the aal2 guard, and /akun/keamanan/mfa needs an estate.
export const Route = createFileRoute('/platform_/mfa')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  beforeLoad: async ({ context, search }) => {
    const auth = await ensureAuthLoaded();
    const isPlatformAdmin = auth.session
      ? await context.queryClient.fetchQuery(platformAdminQuery(auth.session.user.id))
      : false;
    const res = resolvePlatformMfaGuard(auth, isPlatformAdmin, platformRedirectTarget(search.redirect));
    if (res) throw redirect({ href: res.redirect });
  },
  component: PlatformMfaPage,
});

function PlatformMfaPage() {
  const { t } = useTranslation();
  const { redirect: redirectTo } = Route.useSearch();
  return (
    <AuthLayout>
      <PageHeader title={t('platform.mfa_title')} subtitle={t('platform.mfa_intro')} />
      <Card>
        <CardContent>
          <MfaEnroll redirectTo={platformRedirectTarget(redirectTo)} />
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
