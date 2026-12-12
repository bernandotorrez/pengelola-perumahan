import { createFileRoute, Link } from '@tanstack/react-router';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';

export const Route = createFileRoute('/403')({
  component: ForbiddenPage,
});

function ForbiddenPage() {
  return (
    <AuthLayout>
      <PageHeader title="Akses Ditolak" />
      <Alert variant="danger" title="Halaman khusus pengurus/petugas">
        Akun Anda tidak memiliki izin untuk membuka halaman ini.
      </Alert>
      <p className="mt-4">
        <Link to="/" className="font-semibold text-action underline">
          Kembali ke Beranda
        </Link>
      </p>
    </AuthLayout>
  );
}
