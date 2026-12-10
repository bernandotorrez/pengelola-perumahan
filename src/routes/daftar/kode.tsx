import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ensureAuthLoaded } from '@/features/auth/session';
import { useAuth } from '@/features/auth/useAuth';

export const Route = createFileRoute('/daftar/kode')({
  beforeLoad: async () => {
    const auth = await ensureAuthLoaded();
    if (!auth.session) {
      throw redirect({ href: '/masuk?redirect=%2Fdaftar%2Fkode' });
    }
  },
  component: DaftarKodePage,
});

function DaftarKodePage() {
  const { signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <main id="main" className="mx-auto max-w-md px-4 py-8">
      <PageHeader
        title="Masukkan Kode Rumah"
        subtitle="Hubungkan akun Anda dengan rumah di Perumahan KIR 2"
      />
      <Card>
        <CardContent className="space-y-4">
          <Alert variant="info" title="Langkah pendaftaran">
            Masukkan kode undangan rumah 8 karakter dari Ketua RT atau Admin. Penukaran kode rumah
            akan aktif pada tahap berikutnya.
          </Alert>
          <Button
            variant="outline"
            className="w-full"
            onClick={async () => {
              await signOut();
              await navigate({ to: '/masuk' });
            }}
          >
            Keluar
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
