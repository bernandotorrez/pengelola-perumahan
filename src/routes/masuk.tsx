import { createFileRoute, Link } from '@tanstack/react-router';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { SignInForm } from '@/features/auth/components/SignInForm';

export const Route = createFileRoute('/masuk')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  component: MasukPage,
});

function MasukPage() {
  const { redirect } = Route.useSearch();

  return (
    <AuthLayout>
      <PageHeader title="Masuk" subtitle="Masuk ke akun SatuPagar Anda" />
      <Card>
        <CardContent>
          <SignInForm redirectTo={redirect} />
          <p className="mt-4 text-center text-sm text-text-muted">
            Belum punya akun?{' '}
            <Link to="/daftar" className="font-semibold text-action underline">
              Daftar di sini
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
