import { createFileRoute, redirect } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { MfaEnroll } from '@/features/auth/mfa/MfaEnroll';
import { ensureAuthLoaded } from '@/features/auth/session';

export const Route = createFileRoute('/_warga/akun/keamanan/mfa')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  beforeLoad: async () => {
    const auth = await ensureAuthLoaded();
    if (!auth.session) {
      throw redirect({ href: '/masuk' });
    }
  },
  component: MfaEnrollPage,
});

function MfaEnrollPage() {
  const { redirect: redirectTo } = Route.useSearch();
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Aktifkan Verifikasi Dua Langkah (MFA)" backTo="/akun/keamanan" />
      <Card>
        <CardContent>
          <MfaEnroll redirectTo={redirectTo} />
        </CardContent>
      </Card>
    </div>
  );
}
