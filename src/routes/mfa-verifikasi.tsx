import { createFileRoute, redirect } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { MfaChallenge } from '@/features/auth/mfa/MfaChallenge';
import { ensureAuthLoaded } from '@/features/auth/session';

export const Route = createFileRoute('/mfa-verifikasi')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  beforeLoad: async () => {
    const auth = await ensureAuthLoaded();
    if (!auth.session) {
      throw redirect({ href: '/masuk' });
    }
  },
  component: MfaChallengePage,
});

function MfaChallengePage() {
  const { redirect: redirectTo } = Route.useSearch();
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-8">
      <PageHeader title="Verifikasi Dua Langkah" />
      <Card>
        <CardContent>
          <MfaChallenge redirectTo={redirectTo} />
        </CardContent>
      </Card>
    </main>
  );
}
