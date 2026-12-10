import { createFileRoute, Link } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { SignUpForm } from '@/features/auth/components/SignUpForm';

export const Route = createFileRoute('/daftar/')({
  component: DaftarPage,
});

function DaftarPage() {
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-8">
      <PageHeader title="Daftar Akun" subtitle="Buat akun Warga KIR" backTo="/masuk" />
      <Card>
        <CardContent>
          <SignUpForm />
          <p className="mt-4 text-center text-sm text-text-muted">
            Sudah punya akun?{' '}
            <Link to="/masuk" className="font-semibold text-action underline">
              Masuk
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
