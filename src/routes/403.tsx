import { createFileRoute, Link } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';

export const Route = createFileRoute('/403')({
  component: ForbiddenPage,
});

function ForbiddenPage() {
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-8">
      <PageHeader title="Akses Ditolak" />
      <Alert variant="danger" title="Halaman khusus pengurus/petugas">
        Akun Anda tidak memiliki izin untuk membuka halaman ini.
      </Alert>
      <p className="mt-4">
        <Link to="/" className="font-semibold text-action underline">
          Kembali ke Beranda
        </Link>
      </p>
    </main>
  );
}
